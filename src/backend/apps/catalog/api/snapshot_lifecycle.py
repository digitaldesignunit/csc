#!/usr/bin/env python3.13
"""
The snapshot lifecycle (data model spec section 3.2.2, section 7.1, I3,
I3b, I15, I21; decisions 8.16, 8.17, 8.18, 8.30; plan P3).

* ``POST /identities/{id}/snapshots`` --- a new state, always a draft
* ``POST /snapshots/{sid}/supersede`` --- a correction of a published one
* ``POST /snapshots/{sid}/submit|recall|resubmit`` --- the author's steps
* ``POST /snapshots/{sid}/publish|reject|promote|withdraw|reinstate`` ---
  ``moderator(D)``
* ``PATCH /snapshots/{sid}`` --- per-field permission (8.3)
* ``DELETE /snapshots/{sid}`` --- only never-published records (I15)

Every status change appends to ``status_history`` (8.30). One snapshot per
identity is in flight at a time (I3b); ``current_snapshot_id`` always
points at a published, non-superseded snapshot or is null (I3b, 8.17).
"""

# PYTHON STANDARD LIBRARY IMPORTS ---------------------------------------------
import asyncio
import uuid
from datetime import datetime
from typing import Annotated, Any, Dict, List, Optional

# THIRD PARTY LIBRARY IMPORTS -------------------------------------------------
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from pydantic import (BaseModel, ConfigDict, Field, ValidationError,
                      model_validator)
from pymongo import ReturnDocument

# LOCAL IMPORTS ---------------------------------------------------------------
from apps.catalog.file_markers import reconcile_markers, remove_files
from apps.catalog.geo import set_geo_current
from apps.catalog.documents import (
    Capture,
    ComponentSnapshot,
    GeoLocation,
    Geometry,
    Grade,
    PhotoCredit,
    PrismParams,
    Rgb,
    Timestamp,
)
from apps.catalog.lifecycle import (
    chain_position,
    empty_capture_fields,
    patch_problems,
    transition_action,
)
from apps.catalog.models import User
from apps.catalog.permissions import Target, can, dataset_roles
from apps.catalog.read_models import snapshot_body
from apps.catalog.vocab import Precision, ShapeClass
from .access import (
    EVER_PUBLISHED,
    dataset_of,
    deny_write,
    load_identity,
    load_snapshot,
    require,
    viewer_of,
)
from .auth import get_current_active_user
from .identity_lifecycle import PurgeBody, purge_snapshot_record
from .catalog_common import compute_snapshot_etag, now_iso
from .change_log import log_change
from .evidence_fold import recompute_properties
from .snapshot_common import fixture_folders, fixture_path
from .geometry_hooks import (
    derive_sync,
    fitted_map_files,
    recompute_all_stages,
    remove_map_files,
)
from .batches import (
    batch_locks,
    batch_size,
    current_quantity,
    check_batch_correction,
    check_draw_fits,
    draw_parent,
    remaining_of,
)
from .identity_edit import check_cut_allowed, sync_parent_exits

router = APIRouter()

IN_FLIGHT = ('draft', 'pending')


# the PATCH fields that are an input of a derivation stage (geometry_stages.
# stage_input): geometry, the colour of the previews, the class and complexity
# overrides (8.136)
STAGE_INPUT_FIELDS = frozenset({'geometry', 'color', 'shape_class',
                                'complexity'})


# BODIES ----------------------------------------------------------------------
class SnapshotDraftBody(BaseModel):
    """A new snapshot or a correction, as the client sends it. Derived fields
    (frame, bbx, descriptors, fitted proxies, ...) are never accepted."""
    model_config = ConfigDict(extra='forbid')

    name: Optional[str] = None
    effective_from: Optional[Timestamp] = Field(
        None, description='a new snapshot: default now; a correction inherits')
    effective_from_precision: Optional[Precision] = None
    geometry: Geometry
    capture: Optional[Capture] = None
    shape_class: Optional[ShapeClass] = Field(
        None, description='set by hand (assigned); omit to derive')
    complexity: Optional[Grade] = Field(
        None, description='set by hand (assigned); omit to derive')
    fragment: bool = False
    quantity: int = Field(1, ge=1)
    color: Optional[Rgb] = None
    location: Optional[GeoLocation] = None
    notes: Optional[str] = None
    photo_credit: Optional[PhotoCredit] = Field(
        None, description='who the photos of this snapshot come from '
                          '(mutable metadata, 8.128 a)')

    @model_validator(mode='after')
    def _prism_profiles_are_simple(self) -> 'SnapshotDraftBody':
        """A new prism has a simple polygon as its profile (422 otherwise);
        what is stored is not judged on a read."""
        for index, proxy in enumerate(self.geometry.proxies):
            if proxy.primitive != 'prism':
                continue
            problem = PrismParams.model_validate(proxy.params).simple_problem()
            if problem:
                raise ValueError(
                    f'geometry.proxies[{index}]: the prism profile is not a '
                    f'simple polygon ({problem})')
        return self


class ReasonBody(BaseModel):
    reason: str = Field(min_length=1)


class WithdrawBody(BaseModel):
    reason: str = Field(min_length=1)
    replacement_id: Optional[str] = Field(
        None, description='published snapshot to become current instead')


# HELPERS ---------------------------------------------------------------------
def _ts(value: str) -> datetime:
    return datetime.fromisoformat(value.replace('Z', '+00:00'))


async def _snapshots_of(request: Request, identity_id: str) -> List[dict]:
    return await request.app.mongodb_component_snapshots.find(
        {'identity_id': identity_id}).sort('version', 1).to_list(length=None)


def _live(snapshots: List[dict]) -> List[dict]:
    """Published, non-superseded: what resolution, promotion and I3 see."""
    return [s for s in snapshots
            if s.get('status') == 'published' and not s.get('superseded_by')]


def _ensure_nothing_in_flight(snapshots: List[dict],
                              except_id: Optional[str] = None) -> None:
    """I3b: one draft or pending snapshot per identity."""
    for snap in snapshots:
        if snap['_id'] != except_id and snap.get('status') in IN_FLIGHT:
            raise HTTPException(
                status_code=409,
                detail=f'Snapshot v{snap["version"]} is already '
                       f'{snap["status"]}; finish or delete it first (I3b).')


def _ensure_monotonic(snapshot: dict, snapshots: List[dict]) -> None:
    """I3: over live snapshots, effective_from does not go back in time
    as the place grows. A correction shares its predecessor's date and has
    the place of the first record of its ``supersedes`` chain (8.123 b), so
    correcting v0 while v1 is live is in order."""
    mine = _ts(snapshot['effective_from'])
    by_id = {s['_id']: s for s in snapshots}
    by_id[snapshot['_id']] = snapshot
    here = chain_position(snapshot, by_id)
    for other in _live(snapshots):
        if other['_id'] in (snapshot['_id'], snapshot.get('supersedes')):
            continue
        theirs = _ts(other['effective_from'])
        there = chain_position(other, by_id)
        if (there < here and theirs > mine) or \
                (there > here and theirs < mine):
            raise HTTPException(
                status_code=409,
                detail=f'effective_from {snapshot["effective_from"]} breaks '
                       f'the order with v{other["version"]} '
                       f'({other["effective_from"]}); adjust it first (I3).')


def _validated(doc: dict) -> dict:
    try:
        ComponentSnapshot.model_validate(doc)
    except ValidationError as exc:
        first = exc.errors()[0]
        where = '.'.join(str(p) for p in first.get('loc', ()))
        raise HTTPException(status_code=422,
                            detail=f'{where}: {first["msg"]}') from exc
    doc['etag'] = compute_snapshot_etag(doc)
    return doc


def _plain_geometry(geometry: Any) -> Any:
    """A geometry as the model stores it, so that one the client sent and one
    stored at creation compare equal (the PATCH stores the body as it came)."""
    try:
        return Geometry.model_validate(geometry).model_dump(mode='json')
    except ValidationError:
        return geometry


def _check_client_geometry(body: SnapshotDraftBody) -> None:
    """Fitted proxies are derived (3.2.1): a client sends authored ones."""
    for proxy in body.geometry.proxies:
        if proxy.fit.method != 'authored':
            raise HTTPException(
                status_code=422,
                detail='geometry.proxies: only authored proxies are accepted;'
                       ' fitted ones are computed by the server')


def _new_snapshot(body: SnapshotDraftBody, *, identity_id: str, version: int,
                  user: User, effective_from: str, precision: str,
                  supersedes: Optional[str] = None) -> dict:
    now = now_iso()
    data = body.model_dump(mode='json', exclude={
        'effective_from', 'effective_from_precision'})
    doc = {
        **data,
        '_id': str(uuid.uuid4()), 'identity_id': identity_id,
        'version': version, 'status': 'draft',
        'status_changed_by_user_id': user.id, 'status_changed_at': now,
        'status_history': [], 'supersedes': supersedes, 'superseded_by': None,
        'effective_from': effective_from,
        'effective_from_precision': precision,
        'shape_class_source': 'assigned' if body.shape_class else None,
        'complexity_source': 'assigned' if body.complexity is not None
        else None,
        'descriptors': {}, 'properties': {}, 'properties_version': 1,
        'frame': None, 'bbx': None,
        'added_by_user_id': user.id, 'added_by_username': user.username,
        'photo_count': 0, 'mesh_ply_resolutions': {},
        'point_cloud_files': [],
        # a new version is new input for every stage (8.136)
        'derivation_due': now,
        'created': now, 'lastmodified': now,
    }
    return _validated(doc)


new_snapshot_doc = _new_snapshot   # identity_edit builds v0 with it


async def _check_fixture_files(request: Request, old: dict,
                               new: dict) -> None:
    """A fixture path that an edit sets names this snapshot's folder, or that
    of one it corrects (422); the read refuses any other as well."""
    def files(doc: dict) -> set:
        return {f['file'] for f in (doc.get('capture') or {}).get('fixtures')
                or []}
    folders = {parts[0] for parts in map(fixture_path, files(new) - files(old))
               if len(parts) > 1}
    if folders and not folders <= await fixture_folders(request, new):
        raise HTTPException(
            status_code=422,
            detail='capture.fixtures: the file belongs to another snapshot; '
                   'upload it to this one (PUT /snapshots/{sid}/capture/'
                   'fixtures/{index}.ply)')


async def _insert(request: Request, doc: dict) -> JSONResponse:
    await request.app.mongodb_component_snapshots.insert_one(doc)
    # frame + shape class at once, so the draft is usable (decision 6.14)
    doc = await derive_sync(request, doc['_id']) or doc
    return JSONResponse(status_code=201, content=snapshot_body(doc))


async def _change_status(request: Request, user: User, snapshot: dict,
                         to: str, *, reason: Optional[str] = None,
                         also: Optional[Dict[str, Any]] = None) -> dict:
    """Move one snapshot to ``to``: history entry (8.30), new etag; fails
    with 409 if someone changed its status meanwhile."""
    now = now_iso()
    entry = {'from': snapshot['status'], 'to': to, 'at': now,
             'by_user_id': user.id, 'reason': reason}
    updated = {
        **snapshot, **(also or {}), 'status': to,
        'status_changed_by_user_id': user.id, 'status_changed_at': now,
        'status_history': [*(snapshot.get('status_history') or []), entry],
        'lastmodified': now,
    }
    updated = _validated(updated)
    result = await request.app.mongodb_component_snapshots.replace_one(
        {'_id': snapshot['_id'], 'status': snapshot['status']}, updated)
    if result.matched_count == 0:
        raise HTTPException(status_code=409,
                            detail='The snapshot changed meanwhile; reload.')
    return updated


async def _set_current(request: Request, identity_id: str,
                       snapshot_id: Optional[str],
                       user_id: Optional[str] = None) -> None:
    """Point the identity at its current state; logged (I30)."""
    now = now_iso()
    before = await request.app.mongodb_component_identities \
        .find_one_and_update(
            {'_id': identity_id},
            {'$set': {'current_snapshot_id': snapshot_id,
                      'lastmodified': now}},
            return_document=ReturnDocument.BEFORE)
    if before is not None:
        # the near search reads the point of the new current state (8.170)
        await set_geo_current(request.app.mongodb_component_identities,
                              request.app.mongodb_component_snapshots,
                              identity_id, snapshot_id)
        await log_change(request, 'identity', before,
                         {**before, 'current_snapshot_id': snapshot_id},
                         by_user_id=user_id, cause='patch', at=now)


def _transition_or_409(snapshot: dict, to: str) -> str:
    action = transition_action(snapshot.get('status'), to)
    if action is None:
        raise HTTPException(
            status_code=409,
            detail=f'A {snapshot.get("status")} snapshot cannot become {to} '
                   f'(I15).')
    return action


def _ok(doc: dict) -> JSONResponse:
    return JSONResponse(status_code=200, content=snapshot_body(doc))


async def _publish(request: Request, user: User, snapshot: dict,
                   identity: dict, *, promote: bool) -> dict:
    """pending --> published (moderator(D); a child's first snapshot also
    needs moderator of every parent's dataset, 8.8). A correction marks
    its predecessor superseded and replaces it as current."""
    viewer = viewer_of(user)
    first = not any(s.get('status') in EVER_PUBLISHED
                    for s in await _snapshots_of(request, identity['_id']))
    parents = []
    parent_docs = []
    if first:
        for pid in identity.get('parent_identities') or []:
            parent = await request.app.mongodb_component_identities.find_one(
                {'_id': pid})
            if parent is not None:
                parent_docs.append(parent)
                parents.append(await dataset_of(request, parent['dataset']))
    target = Target(dataset=await dataset_of(request, identity.get('dataset')),
                    kind='snapshot', status=snapshot.get('status'),
                    author_id=snapshot.get('added_by_user_id'),
                    parent_datasets=tuple(parents))
    if not can(viewer, 'publish', target):
        raise deny_write(viewer, 'publish')
    _refuse_withdrawn(identity)                       # after the right (8.190)
    # the parents may have changed since the cut was recorded (8.34)
    await check_cut_allowed(request, parent_docs)
    _ensure_monotonic(snapshot, await _snapshots_of(request, identity['_id']))

    # a draw, or a correction of a drawn piece, checks the batch it takes
    # from; a correction of a batch checks what was drawn (8.105, I32). One
    # lock per batch makes the check and the publish one step.
    batch = None
    parent_ids = identity.get('parent_identities') or []
    if len(parent_ids) == 1 and (first or snapshot.get('supersedes')):
        parent = parent_docs[0] if parent_docs else \
            await request.app.mongodb_component_identities.find_one(
                {'_id': parent_ids[0]})
        batch = await draw_parent(request, [parent]) if parent else None
    lock_ids = sorted({identity['_id'], *([batch['_id']] if batch else [])})
    async with batch_locks(lock_ids):
        if batch is not None:
            await check_draw_fits(request, batch,
                                  snapshot.get('quantity') or 1,
                                  excluding=identity['_id'])
        if snapshot.get('supersedes'):
            await check_batch_correction(request, identity,
                                         snapshot.get('quantity') or 1)
        published = await _publish_locked(
            request, user, snapshot, identity, promote=promote, first=first,
            parent_docs=parent_docs, batch=batch)
    return published


async def _publish_locked(request: Request, user: User, snapshot: dict,
                          identity: dict, *, promote: bool, first: bool,
                          parent_docs: List[dict],
                          batch: Optional[dict]) -> dict:
    predecessor = None
    if snapshot.get('supersedes'):
        predecessor = await request.app.mongodb_component_snapshots.find_one(
            {'_id': snapshot['supersedes']})
        if predecessor is None or predecessor.get('status') != 'published' \
                or predecessor.get('superseded_by'):
            raise HTTPException(
                status_code=409,
                detail='The snapshot it corrects is no longer a published, '
                       'uncorrected one (I21).')
    published = await _change_status(request, user, snapshot, 'published')
    if batch is not None and (await remaining_of(request, batch)) < 0:
        # another worker published a draw meanwhile: put this one back
        await _change_status(request, user, published, 'pending',
                             reason='the batch was overdrawn')
        raise HTTPException(
            status_code=409,
            detail='The batch has fewer elements left than this draw takes '
                   '(8.105).')
    current = identity.get('current_snapshot_id')
    if predecessor is not None:
        await request.app.mongodb_component_snapshots.update_one(
            {'_id': predecessor['_id']},
            {'$set': {'superseded_by': published['_id'],
                      'lastmodified': now_iso()}})
        if current == predecessor['_id']:
            current = published['_id']
            await _set_current(request, identity['_id'], current, user.id)
    if (promote and predecessor is None) or not current:
        # I3b: a current snapshot exists whenever a live one does; a
        # correction became current above only if what it corrects was
        # current, `promote` is ignored for it (8.123 b)
        await _set_current(request, identity['_id'], published['_id'],
                           user.id)
    if first and parent_docs:
        # the cut takes effect: the parents leave circulation (8.8)
        await sync_parent_exits(request, [p['_id'] for p in parent_docs],
                                user_id=user.id, source=identity['_id'])
    if predecessor is not None and (
            predecessor.get('quantity') or 1) != (snapshot.get('quantity')
                                                  or 1):
        # a corrected batch size can bring the batch's split about or back
        await sync_parent_exits(request, [identity['_id']], user_id=user.id,
                                source=identity['_id'])
    # a new live state moves the as-of windows of the evidence (4.4)
    await recompute_properties(request, identity['_id'])
    return published


def _refuse_withdrawn(identity: dict) -> None:
    """A withdrawn element stays out of circulation (8.190): a version of it
    is not submitted, published or made current, whoever asks, an admin
    included. Recall, reject, back to draft and delete stay."""
    if identity.get('withdrawn'):
        raise HTTPException(status_code=409,
                            detail='The component is withdrawn.')


# CREATE ----------------------------------------------------------------------
@router.post('/identities/{identity_id}/snapshots', status_code=201,
             summary='Record a new snapshot of a component (always a draft)')
async def create_snapshot(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    identity_id: str,
    body: SnapshotDraftBody,
):
    """contributor(D). ``effective_from`` defaults to now. Only for a component
    in circulation: an exited component re-enters first (section 3.1.3)."""
    identity = (await load_identity(request, current_user, identity_id,
                                    'create_snapshot')).record
    if identity.get('withdrawn'):
        raise HTTPException(status_code=409,
                            detail='The component is withdrawn.')
    if identity.get('exit'):
        raise HTTPException(
            status_code=409,
            detail='The component is out of circulation; it re-enters '
                   'before it gets a new snapshot (section 3.1.3).')
    _check_client_geometry(body)
    size = await current_quantity(request, identity)
    if size is not None:
        # every identity keeps the quantity it was recorded with (I32); a
        # correction is the way to change it
        if 'quantity' in body.model_fields_set and body.quantity != size:
            raise HTTPException(
                status_code=422,
                detail=f'quantity: this component records {size} and keeps '
                       f'it in later snapshots; correct the snapshot to change it '
                       f'(I32).')
        body = body.model_copy(update={'quantity': size})
    snapshots = await _snapshots_of(request, identity_id)
    _ensure_nothing_in_flight(snapshots)
    version = max((s['version'] for s in snapshots), default=-1) + 1
    effective_from = body.effective_from
    precision = body.effective_from_precision
    origin = identity.get('origin') or {}
    if effective_from is None and identity.get('past_cycles') \
            and origin.get('at') and not any(
                _ts(s['effective_from']) >= _ts(origin['at'])
                for s in _live(snapshots)):
        # the first state after a re-entry starts with it (8.19)
        effective_from = origin['at']
        precision = precision or origin.get('at_precision') or 'exact'
    doc = _new_snapshot(
        body, identity_id=identity_id, version=version, user=current_user,
        effective_from=effective_from or now_iso(),
        precision=precision or 'exact')
    return await _insert(request, doc)


@router.post('/snapshots/{snapshot_id}/supersede', status_code=201,
             summary='Correct a published snapshot (a new draft)')
async def supersede_snapshot(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    snapshot_id: str,
    body: SnapshotDraftBody,
):
    """contributor(D). The correction inherits ``effective_from``; on
    publish it marks the old one superseded (section 3.2.2, I21)."""
    loaded = await load_snapshot(request, current_user, snapshot_id,
                                 'supersede_snapshot')
    old, identity = loaded.record, loaded.identity
    if identity.get('withdrawn'):
        # a withdrawn element stays out of circulation (8.190): a correction
        # would publish a new state of it; reinstate it first
        raise HTTPException(status_code=409,
                            detail='The component is withdrawn.')
    if old.get('status') != 'published' or old.get('superseded_by'):
        raise HTTPException(
            status_code=409,
            detail='Only a published, uncorrected snapshot is corrected '
                   '(I21).')
    _check_client_geometry(body)
    snapshots = await _snapshots_of(request, identity['_id'])
    old_quantity = old.get('quantity') or 1
    if 'quantity' not in body.model_fields_set:
        body = body.model_copy(update={'quantity': old_quantity})
    if old_quantity > 1 or body.quantity != old_quantity:
        # the quantity is the same in every state (I32): a correction may
        # change it, not below what was drawn, and only while no other state
        # would then disagree
        await check_batch_correction(request, identity, body.quantity)
        if body.quantity != old_quantity and any(
                s['_id'] != old['_id'] for s in _live(snapshots)):
            raise HTTPException(
                status_code=409,
                detail='The component has other snapshots that record '
                       f'{old_quantity}; correct the quantity while it has '
                       'one snapshot only (I32).')
    _ensure_nothing_in_flight(snapshots)
    version = max(s['version'] for s in snapshots) + 1
    doc = _new_snapshot(
        body, identity_id=identity['_id'], version=version, user=current_user,
        effective_from=old['effective_from'],
        precision=old.get('effective_from_precision') or 'exact',
        supersedes=old['_id'])
    return await _insert(request, doc)


# THE AUTHOR'S STEPS ----------------------------------------------------------
@router.post('/snapshots/{snapshot_id}/submit',
             summary='draft --> pending (author; never publishes, 8.120)')
async def submit_snapshot(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    snapshot_id: str,
):
    """Nobody publishes directly (8.120): for every role the submit only moves
    draft --> pending. Publishing is the separate ``/publish`` route
    (moderator(D)), also for a moderator's own submission. The old
    ``?publish=1&promote=1`` of earlier clients is not a parameter any more
    and is ignored, so such a client still gets its plain submit."""
    loaded = await load_snapshot(
        request, current_user, snapshot_id,
        lambda s: _transition_or_409(s, 'pending'))
    snapshot = loaded.record
    _refuse_withdrawn(loaded.identity)
    # the frame and the class are current when it goes to review (6.14)
    snapshot = await derive_sync(request, snapshot_id) or snapshot
    return _ok(await _change_status(request, current_user, snapshot,
                                    'pending'))


@router.post('/snapshots/{snapshot_id}/recall',
             summary='pending --> draft (author, 8.18)')
async def recall_snapshot(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    snapshot_id: str,
):
    loaded = await load_snapshot(
        request, current_user, snapshot_id,
        lambda s: _transition_or_409(s, 'draft'))
    snapshot = loaded.record
    return _ok(await _change_status(request, current_user, snapshot, 'draft'))


@router.post('/snapshots/{snapshot_id}/resubmit',
             summary='rejected --> draft (author)')
async def resubmit_snapshot(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    snapshot_id: str,
):
    loaded = await load_snapshot(
        request, current_user, snapshot_id,
        lambda s: _transition_or_409(s, 'draft'))
    snapshot, identity = loaded.record, loaded.identity
    _ensure_nothing_in_flight(await _snapshots_of(request, identity['_id']),
                              except_id=snapshot['_id'])
    return _ok(await _change_status(request, current_user, snapshot, 'draft'))


# MODERATION ------------------------------------------------------------------
@router.post('/snapshots/{snapshot_id}/publish',
             summary='pending --> published (moderator(D))')
async def publish_snapshot(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    snapshot_id: str,
    promote: bool = Query(False, description='also make it current'),
):
    loaded = await load_snapshot(request, current_user, snapshot_id, None)
    snapshot, identity = loaded.record, loaded.identity
    _transition_or_409(snapshot, 'published')
    return _ok(await _publish(request, current_user, snapshot, identity,
                              promote=promote))


@router.post('/snapshots/{snapshot_id}/reject',
             summary='pending --> rejected with a reason (moderator(D))')
async def reject_snapshot(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    snapshot_id: str,
    body: ReasonBody,
):
    loaded = await load_snapshot(
        request, current_user, snapshot_id,
        lambda s: _transition_or_409(s, 'rejected'))
    snapshot = loaded.record
    return _ok(await _change_status(request, current_user, snapshot,
                                    'rejected', reason=body.reason))


@router.post('/snapshots/{snapshot_id}/promote',
             summary='Make a published snapshot current (moderator(D))')
async def promote_snapshot(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    snapshot_id: str,
):
    loaded = await load_snapshot(request, current_user, snapshot_id,
                                 'promote')
    snapshot, identity = loaded.record, loaded.identity
    _refuse_withdrawn(identity)
    if snapshot.get('status') != 'published' or snapshot.get('superseded_by'):
        raise HTTPException(
            status_code=409,
            detail='Only a published, uncorrected snapshot becomes current.')
    await _set_current(request, identity['_id'], snapshot['_id'],
                       current_user.id)
    return _ok(snapshot)


@router.post('/snapshots/{snapshot_id}/withdraw',
             summary='published --> withdrawn with a reason (moderator(D))')
async def withdraw_snapshot(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    snapshot_id: str,
    body: WithdrawBody,
):
    """The current snapshot falls back to ``replacement_id`` or the latest
    remaining live one, else null (section 3.1.4, 8.17)."""
    loaded = await load_snapshot(
        request, current_user, snapshot_id,
        lambda s: _transition_or_409(s, 'withdrawn'))
    snapshot, identity = loaded.record, loaded.identity
    if body.replacement_id:
        # a replacement makes another version current: not on a withdrawn
        # element (8.190); a plain withdrawal stays allowed
        _refuse_withdrawn(identity)
    snapshots = await _snapshots_of(request, identity['_id'])
    remaining = [s for s in _live(snapshots) if s['_id'] != snapshot['_id']]
    replacement = None
    if body.replacement_id:
        replacement = next((s for s in remaining
                            if s['_id'] == body.replacement_id), None)
        if replacement is None:
            raise HTTPException(
                status_code=422,
                detail='replacement_id must be another published, '
                       'uncorrected snapshot of this component.')
    withdrawn = await _change_status(request, current_user, snapshot,
                                     'withdrawn', reason=body.reason)
    if identity.get('current_snapshot_id') == snapshot['_id'] or replacement:
        fallback = replacement or (remaining[-1] if remaining else None)
        await _set_current(request, identity['_id'],
                           fallback['_id'] if fallback else None,
                           current_user.id)
    await recompute_properties(request, identity['_id'])
    return _ok(withdrawn)


@router.post('/snapshots/{snapshot_id}/reinstate',
             summary='withdrawn --> published (moderator(D))')
async def reinstate_snapshot(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    snapshot_id: str,
):
    loaded = await load_snapshot(
        request, current_user, snapshot_id,
        lambda s: _transition_or_409(s, 'published'))
    snapshot, identity = loaded.record, loaded.identity
    _refuse_withdrawn(identity)       # reinstate the element first (8.190)
    published = await _change_status(request, current_user, snapshot,
                                     'published')
    if not identity.get('current_snapshot_id') \
            and not published.get('superseded_by'):
        await _set_current(request, identity['_id'], published['_id'],
                           current_user.id)
    await recompute_properties(request, identity['_id'])
    return _ok(published)


# EDIT, DELETE ----------------------------------------------------------------
@router.patch('/snapshots/{snapshot_id}',
              summary='Edit a snapshot; per-field permission (8.3)')
async def patch_snapshot(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    snapshot_id: str,
    body: Annotated[Dict[str, Any], Body()],
):
    """
    Before publish: a draft --- author / moderator(D); a pending one ---
    moderator(D) (8.18); a rejected one --- nobody. After publish:
    moderator(D) for mutable metadata, valid time and overrides, and for a
    frozen ``capture`` field that is still empty, once (8.123 a); other
    frozen fields --> 409 pointing at /supersede; derived fields --> 422.
    """
    loaded = await load_snapshot(request, current_user, snapshot_id, None,
                                 files=True)
    snapshot, identity = loaded.record, loaded.identity
    viewer = loaded.viewer
    dataset = await dataset_of(request, identity.get('dataset'))
    roles = dataset_roles(viewer, dataset)
    fields = {k: (list(v) if k == 'capture' and isinstance(v, dict) else [])
              for k, v in body.items()}
    problems = patch_problems(
        'snapshot', fields, status=snapshot.get('status'),
        is_author=current_user.id == snapshot.get('added_by_user_id'),
        is_moderator=viewer.is_admin or 'moderator' in roles,
        fillable=empty_capture_fields(snapshot.get('capture')))
    if problems.get('derived'):
        raise HTTPException(status_code=422, detail={
            'message': 'Server-maintained fields cannot be set.',
            'fields': problems['derived']})
    if problems.get('frozen'):
        raise HTTPException(status_code=409, detail={
            'message': 'Frozen on a published snapshot; record a correction '
                       '(POST /snapshots/{sid}/supersede).',
            'fields': problems['frozen']})
    if problems.get('forbidden'):
        raise deny_write(viewer, 'edit ' + ', '.join(problems['forbidden']))
    updated = {**snapshot}
    for key, value in body.items():
        if key == 'capture' and isinstance(value, dict) \
                and snapshot.get('status') in EVER_PUBLISHED:
            updated['capture'] = {**(snapshot.get('capture') or {}), **value}
        else:
            updated[key] = value
    if body.get('photo_credit') is not None:
        # stored as the model gives it (stripped, a blank url dropped), as on
        # create (8.128); an invalid one is left for _validated's 422
        try:
            updated['photo_credit'] = PhotoCredit.model_validate(
                body['photo_credit']).model_dump()
        except ValidationError:
            pass
    for key in ('shape_class', 'complexity'):
        if key in body:
            # a value is an override; null returns it to derived (8.55): the
            # source says derived, the old value stays until the stage
            # recomputes it, and the stage's stamp goes so that it does
            if body[key] is not None:
                updated[f'{key}_source'] = 'assigned'
            else:
                updated[key] = snapshot.get(key)
                updated[f'{key}_source'] = 'derived' \
                    if snapshot.get(key) is not None else None
            derivation = dict(updated.get('derivation') or {})
            derivation.pop(key, None)
            updated['derivation'] = derivation
    stale_files = None
    if 'geometry' in body:
        _check_client_geometry(SnapshotDraftBody.model_validate(
            {'geometry': body['geometry']}))
        # the file markers follow the new geometry: a mesh or cloud that was
        # replaced or removed no longer has its file (0.6.3.1)
        stale_files = reconcile_markers(
            _plain_geometry(snapshot.get('geometry')),
            _plain_geometry(body['geometry']),
            snapshot.get('mesh_ply_resolutions'),
            snapshot.get('point_cloud_files'))
        updated['mesh_ply_resolutions'] = stale_files.resolutions
        updated['point_cloud_files'] = stale_files.cloud_files
    updated['lastmodified'] = now_iso()
    if set(body) & STAGE_INPUT_FIELDS:
        # the previews read the colour, the stages the geometry and the
        # overrides (8.136); an override or a geometry also goes to the sync
        # stages below
        updated['derivation_due'] = updated['lastmodified']
    updated = _validated(updated)
    if 'capture' in body:
        await _check_fixture_files(request, snapshot, updated)
    if 'effective_from' in body and snapshot.get('status') in EVER_PUBLISHED:
        _ensure_monotonic(updated,
                          await _snapshots_of(request, identity['_id']))
    await request.app.mongodb_component_snapshots.replace_one(
        {'_id': snapshot['_id']}, updated)
    if ('location' in body
            and identity.get('current_snapshot_id') == snapshot['_id']):
        # the point of the current state moves with its location (8.170)
        await set_geo_current(request.app.mongodb_component_identities,
                              request.app.mongodb_component_snapshots,
                              identity['_id'], snapshot['_id'])
    await log_change(request, 'snapshot', snapshot, updated,
                     by_user_id=current_user.id, cause='patch',
                     at=updated['lastmodified'])
    if 'geometry' in body:
        # the old fit is gone with the old geometry: its maps too
        await asyncio.to_thread(
            remove_map_files, request.app.snapshot_proxies_dir,
            fitted_map_files(snapshot))
        if stale_files is not None and stale_files.changed:
            await asyncio.to_thread(
                remove_files, request.app.snapshot_meshes_dir,
                request.app.snapshot_point_clouds_dir, snapshot['_id'],
                stale_files)
    if 'geometry' in body or 'shape_class' in body:
        # frame and class follow at once (spec 4.3, stage 1: every draft
        # geometry write; 8.55: a cleared override is recomputed)
        updated = await derive_sync(request, snapshot['_id']) or updated
    if 'effective_from' in body and snapshot.get('status') in EVER_PUBLISHED \
            and identity.get('parent_identities'):
        # a cut's date moves the parents' exit with it (8.8)
        await sync_parent_exits(request, identity['parent_identities'],
                                user_id=current_user.id,
                                source=identity['_id'])
    if 'effective_from' in body and snapshot.get('status') in EVER_PUBLISHED:
        # it moves the windows the evidence resolves into (4.4)
        await recompute_properties(request, identity['_id'])
        updated = await request.app.mongodb_component_snapshots.find_one(
            {'_id': snapshot['_id']}) or updated
    return _ok(updated)


@router.post('/snapshots/{snapshot_id}/proxies/recompute',
             summary='Recompute every derived field of one snapshot '
                     '(moderator(D))')
async def recompute_geometry(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    snapshot_id: str,
):
    """Runs all stages of the geometry runner (spec section 4.3) on the
    snapshot, stale or not: frame, shape class (unless assigned), proxies
    and deviation maps, descriptors, complexity (unless assigned) and the
    preview. Overrides stay. Works while the snapshot is a draft too."""
    loaded = await load_snapshot(request, current_user, snapshot_id,
                                 'override_derived')
    snapshot = loaded.record
    return _ok(await recompute_all_stages(request, snapshot_id) or snapshot)


@router.delete('/snapshots/{snapshot_id}',
               summary='Delete a never-published snapshot (author or '
                       'moderator(D))')
async def delete_snapshot(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    snapshot_id: str,
    purge: bool = Query(
        False, description='admin: purge, whatever the status (3.1.4)'),
    body: Optional[PurgeBody] = None,
):
    """Only draft / pending / rejected (I15); a published one is
    withdrawn instead. Files go with it. ``?purge=1``: admin, anything,
    leaves a 410 stub."""
    loaded = await load_snapshot(request, current_user, snapshot_id, None)
    snapshot, identity = loaded.record, loaded.identity
    if purge:
        return await purge_snapshot_record(request, current_user, snapshot,
                                           identity, body)
    if snapshot.get('status') not in ('draft', 'pending', 'rejected'):
        # for everyone, admin included: published records are withdrawn
        raise HTTPException(
            status_code=409,
            detail='A published snapshot is never deleted; withdraw it '
                   '(I15).')
    await require(request, current_user, 'delete_record', identity=identity,
                  snapshot=snapshot)
    from .snapshot_common import _delete_snapshot_disk_assets  # avoid a cycle
    _delete_snapshot_disk_assets(request, snapshot_id)
    await request.app.mongodb_component_snapshots.delete_one(
        {'_id': snapshot_id, 'status': {'$in': ['draft', 'pending',
                                                'rejected']}})
    return JSONResponse(status_code=200, content={
        'ok': True, 'snapshot_id': snapshot_id,
        'identity_id': identity['_id']})
