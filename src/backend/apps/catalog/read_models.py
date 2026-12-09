#!/usr/bin/env python3.13
"""
What the read routes serve: the 0.6 documents (``documents.py``) plus the
few row shapes that are not a stored document (plan P2, read-only
catch-up).

The 0.5 response models in ``models.py`` stay with the 0.5 write routes
until their phase rebuilds them (P3 / P4 / P7).
"""

# PYTHON STANDARD LIBRARY IMPORTS ---------------------------------------------
from typing import Any, Dict, List, Literal, Optional, Union

# THIRD PARTY LIBRARY IMPORTS -------------------------------------------------
from pydantic import BaseModel, ConfigDict, Field

# LOCAL IMPORTS ---------------------------------------------------------------
from apps.catalog import documents
from apps.catalog.documents import (
    ComponentSnapshot,
    Exit,
    Frame,
    GeoLocation,
    Geometry,
    Origin,
)
from apps.catalog.vocab import Precision, ShapeClass, Status


# PASSPORT --------------------------------------------------------------------
class ComponentIdentity(documents.ComponentIdentity):
    """The component as the read routes serve it: the stored document plus the
    status of the reservation. ``reserved`` holds the id of the reserving
    user, which an anonymous caller never gets (8.101); ``is_reserved``
    stays for everyone. ``remaining`` is derived for a batch (8.105): its
    recorded quantity minus the pieces drawn, None for anything else.
    ``can_undo_deinstall`` says whether the undo of the deinstall act is open
    (the passport and the single component read; False elsewhere). Same
    name as the stored model, so the generated frontend type keeps it."""
    is_reserved: bool = False
    remaining: Optional[int] = None
    # response-only (8.115 a, P11): true while a deinstall act can still be
    # taken back; the Actions menu shows "Undo deinstallation" only then
    can_undo_deinstall: bool = False
    # response-only (8.195): a draft or pending version of the element exists.
    # Only the fact, for a contributor or moderator of the dataset and admins;
    # a constant False for everyone else. Not in the exports.
    has_open_snapshot: bool = False


class ComponentPassport(BaseModel):
    """``GET /identities/{id}/compose``: one component and its snapshots."""
    identity: ComponentIdentity
    snapshots: List[ComponentSnapshot]
    # only with ?include=evidence (spec 7.2): the published evidence, as the
    # caller sees it (the shape of GET /evidence/{id})
    evidence: Optional[List[Dict[str, Any]]] = None


def identity_body(doc: Dict[str, Any]) -> Dict[str, Any]:
    """The identity as the read routes serve it. ``has_open_snapshot`` is left
    out: only a route that computed it puts it in (8.195), so a write response
    or a batch row never claims a False it did not look up."""
    return ComponentIdentity.model_validate(
        {**doc, 'is_reserved': bool(doc.get('reserved'))}).model_dump(
        by_alias=True, mode='json', exclude={'has_open_snapshot'})


def snapshot_body(doc: Dict[str, Any]) -> Dict[str, Any]:
    body = ComponentSnapshot.model_validate(doc) \
        .model_dump(by_alias=True, mode='json')
    # a stage error is operational: the stored text stays on the document
    # (and in the runner's log); readers only see that a stage failed
    stamps = {stage: stamp
              for stage, stamp in (body.get('derivation') or {}).items()
              if stamp}
    for stamp in stamps.values():
        if stamp.get('error'):
            stamp['error'] = 'failed'
    body['derivation'] = stamps
    return body


def passport_body(identity_doc: Dict[str, Any],
                  snapshot_docs: List[Dict[str, Any]]) -> Dict[str, Any]:
    return {'identity': identity_body(identity_doc),
            'snapshots': [snapshot_body(doc) for doc in snapshot_docs]}


# CATALOG ROW (GET /identities?expand=shallow) --------------------------------
class FitAbout(BaseModel):
    """The match of a dimension search *about this size* (8.169)."""
    mode: Literal['about']
    deviation: float = Field(
        description='largest relative deviation of the three sorted sides, '
                    'as a ratio (0.08 = 8 %)')


class FitCanHold(BaseModel):
    """The match of a dimension search *can hold this size* (8.169)."""
    mode: Literal['can_hold']
    waste_mm3: float = Field(
        description='box volume of the component minus the asked volume, in mm3')
    waste_percent: float = Field(
        description='that waste as a share of the box volume of the component, '
                    'in per cent')


class CatalogRow(BaseModel):
    """
    One catalog list row: component core + current-snapshot metadata. Not a
    stored document; the list, map and children routes serve it.
    """
    model_config = ConfigDict(populate_by_name=True)

    id: str = Field(alias='_id')
    catalog_number: int
    original_function: str
    material: str
    material_class: str
    trade_name: Optional[str] = None
    dataset: str
    origin: Optional[Origin] = None
    exit: Optional[Exit] = None
    reserved: str = ''
    reserved_by_username: Optional[str] = None
    is_reserved: bool = False
    is_public: bool = False
    has_preview: Optional[bool] = Field(
        default=None,
        description='whether the current snapshot has a rendered preview '
                    '(list rows only; absent elsewhere)')
    current_snapshot_id: Optional[str] = None
    fit: Optional[Union[FitAbout, FitCanHold]] = Field(
        default=None,
        description='how close the component is to the asked size, while the '
                    'list has a dimension search (fit_mode); absent otherwise')
    distance_m: Optional[float] = Field(
        default=None,
        description='distance in metres from the near point of the list '
                    '(near_lat, near_lon) to the component, on the layer asked '
                    '(near_layer); absent without a near search')
    # current snapshot
    identity_id: str
    version: int
    status: Status
    name: Optional[str] = None
    effective_from: Optional[str] = None
    effective_from_precision: Optional[Precision] = None
    shape_class: Optional[ShapeClass] = None
    complexity: Optional[int] = None
    fragment: bool = False
    quantity: int = 1
    color: Optional[List[int]] = None
    location: Optional[GeoLocation] = None
    bbx: Optional[List[float]] = None
    frame: Optional[Frame] = None
    etag: Optional[str] = None
    created: str
    lastmodified: str


class ComponentRow(CatalogRow):
    """The row of ``GET /identities/{id}?expand=shallow`` (8.202): a catalog
    row that also exists for a component without a current snapshot (all its
    published snapshots were withdrawn, 8.17). Then ``current_snapshot_id``,
    ``version`` and ``status`` are null, ``identity_id``, ``created`` and
    ``lastmodified`` are the component's, and ``quantity`` is the recorded one
    (8.205), null only when nothing was ever published. The list, map and
    children routes keep ``CatalogRow``, whose snapshot fields are always
    there."""
    current_snapshot_id: Optional[str] = None
    version: Optional[int] = None
    status: Optional[Status] = None
    quantity: Optional[int] = None


class LocationPoint(BaseModel):
    """One component on the location map (``GET /identities/locations``): where
    it is and what the map colours and labels it by."""
    id: str
    catalog_number: Optional[int] = None
    name: Optional[str] = None
    lat: float
    lon: float
    original_function: Optional[str] = None
    dataset: Optional[str] = None
    material: Optional[str] = None
    shape_class: Optional[str] = None
    in_place: bool = Field(
        default=False,
        description='still in place: identified in its works, not yet '
                    'deinstalled')


class LocationMap(BaseModel):
    """The points of the location map (decisions 8.170, 8.171)."""
    layer: Literal['current', 'origin']
    total: int = Field(
        description='the components this caller may see that match the filters')
    displayed: int = Field(
        description='of those, the ones with a point on the layer')
    left_out: int = Field(
        description='the components without a point on the layer')
    points: List[LocationPoint]


class SimilarPiece(BaseModel):
    """One neighbour: how far it is in descriptor space, and its list row."""
    distance: float = Field(
        description='Euclidean distance in the standardised descriptor space '
                    '(each dimension in standard deviations over the '
                    'catalog); smaller is more similar. Not metres or mm; '
                    'compare within one answer.')
    piece: 'CatalogRow'


class SimilarPieces(BaseModel):
    """``GET /identities/{id}/similar``: the nearest components by descriptor."""
    query_id: str
    basis: Literal['radial_signature', 'scalars', 'hks']
    basis_label: str
    computed_at: Optional[str] = Field(
        default=None, description='when the matrix of the catalog was built')
    considered: int = Field(
        description='how many visible components that pass the filters were '
                    'ranked (the query component not among them)')
    results: List[SimilarPiece]


def catalog_row(doc: Dict[str, Any],
                model: type = CatalogRow) -> Dict[str, Any]:
    """An aggregation row (identity + ``current_snapshot``) -> CatalogRow.
    Without a snapshot (only ``ComponentRow``) the snapshot fields are empty,
    the ids and times are the identity's and ``quantity`` is the
    ``recorded_quantity`` the caller put on the row."""
    snap = doc.get('current_snapshot') or {}
    if not snap:
        snap = {'identity_id': doc['_id'], 'created': doc.get('created'),
                'lastmodified': doc.get('lastmodified'),
                'quantity': doc.get('recorded_quantity')}
    row = {
        '_id': doc['_id'],
        'catalog_number': doc.get('catalog_number'),
        'original_function': doc.get('original_function'),
        'material': doc.get('material'),
        'material_class': doc.get('material_class'),
        'trade_name': doc.get('trade_name'),
        'dataset': doc.get('dataset'),
        'origin': doc.get('origin'),
        'exit': doc.get('exit'),
        'reserved': doc.get('reserved') or '',
        'reserved_by_username': doc.get('reserved_by_username'),
        'is_reserved': bool(doc.get('reserved')),
        'is_public': bool(doc.get('is_public')),
        'has_preview': doc.get('has_preview'),
        'current_snapshot_id': doc.get('current_snapshot_id'),
        'fit': doc.get('fit'),
        'distance_m': doc.get('distance_m'),
        **{key: snap.get(key) for key in (
            'identity_id', 'version', 'status', 'name', 'effective_from',
            'effective_from_precision', 'shape_class', 'complexity',
            'color', 'location', 'bbx', 'frame', 'etag', 'created',
            'lastmodified')},
        'fragment': bool(snap.get('fragment')),
        'quantity': (snap.get('quantity') or 1) if doc.get('current_snapshot')
        else snap.get('quantity'),
    }
    out = model.model_validate(row).model_dump(by_alias=True,
                                               mode='json')
    if out.get('fit') is None:
        del out['fit']          # only a list with a dimension search has one
    if out.get('distance_m') is None:
        del out['distance_m']   # nor has a list without a near search
    return out


# SNAPSHOT ROWS ---------------------------------------------------------------
class SnapshotSummaryItem(BaseModel):
    """Row for ``GET /identities/{id}/snapshots``."""
    model_config = ConfigDict(populate_by_name=True)

    id: str = Field(alias='_id')
    identity_id: str
    version: int
    status: Status
    is_current: bool
    name: Optional[str] = None
    effective_from: str
    effective_from_precision: Precision = 'exact'
    supersedes: Optional[str] = None
    superseded_by: Optional[str] = None
    added_by_user_id: Optional[str] = None
    added_by_username: Optional[str] = None
    status_changed_at: Optional[str] = None
    geometry_failed: bool = False
    created: str
    lastmodified: str


GEOMETRY_STAGES = ('frame', 'shape_class', 'proxies')


def geometry_failed(doc: Dict[str, Any]) -> bool:
    """True when frame, class or proxy could not be derived: the frame, size,
    class and proxies the snapshot shows are those of an earlier geometry
    (decision 8.60). The text of the error is never part of this."""
    derivation = doc.get('derivation') or {}
    return any((derivation.get(stage) or {}).get('error')
               for stage in GEOMETRY_STAGES)


class PendingSnapshotItem(BaseModel):
    """Row for the moderation queue ``GET /snapshots/pending``."""
    model_config = ConfigDict(populate_by_name=True)

    id: str = Field(alias='_id')
    identity_id: str
    version: int
    status: Status
    is_current: bool
    name: Optional[str] = None
    created: str
    catalog_number: Optional[int] = None
    original_function: Optional[str] = None
    material: Optional[str] = None
    dataset: Optional[str] = None
    identity_withdrawn: bool = Field(
        default=False, description='the component is withdrawn (8.190): no publish')
    live_version: Optional[int] = Field(
        default=None,
        description='Number of the current snapshot of the component, if any')
    supersedes: Optional[str] = Field(
        default=None, description='set when this corrects a published one')
    added_by_username: Optional[str] = None


class MySnapshotItem(BaseModel):
    """Row for ``GET /snapshots?mine=1``: one of the caller's own snapshots,
    with the component it belongs to and, for a rejected one, the reason."""
    model_config = ConfigDict(populate_by_name=True)

    id: str = Field(alias='_id')
    identity_id: str
    version: int
    status: Status
    is_current: bool
    name: Optional[str] = None
    created: str
    status_changed_at: Optional[str] = None
    catalog_number: Optional[int] = None
    original_function: Optional[str] = None
    material: Optional[str] = None
    dataset: Optional[str] = None
    identity_withdrawn: bool = Field(
        default=False, description='the component is withdrawn (8.190): no submit')
    supersedes: Optional[str] = Field(
        default=None, description='set when this corrects a published one')
    rejection_reason: Optional[str] = Field(
        default=None, description='the moderator\'s reason, when rejected')


class Tombstone(BaseModel):
    """A withdrawn record seen from outside its dataset (8.17): 200 with
    this body instead of the record."""
    model_config = ConfigDict(populate_by_name=True)

    id: str = Field(alias='_id')
    kind: Literal['identity', 'snapshot', 'evidence']
    status: Literal['withdrawn']
    withdrawn_at: Optional[str] = None
    version: Optional[int] = None
    catalog_number: Optional[int] = None
    identity_id: Optional[str] = None
    current_snapshot_id: Optional[str] = None
    duplicate_of: Optional[str] = None


class CatalogSharedTypesEnvelope(BaseModel):
    """Codegen-only: the shared value types (``/schema/catalog-shared``)."""
    frame: Frame
    location: GeoLocation
    geometry: Geometry
