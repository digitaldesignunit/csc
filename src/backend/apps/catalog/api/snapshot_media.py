#!/usr/bin/env python3.13
"""
Photos, the preview image and the capture fixtures of a snapshot.

* `GET
    /snapshots/{snapshot_id}/preview`
    -> rendered catalog thumbnail
* `GET
    /snapshots/{snapshot_id}/photos`
    -> list occupied photo slot indices (no per-slot probing)
* `GET|PUT|DELETE
    /snapshots/{snapshot_id}/photos/{index}`
    -> user photos (JPEG)
* `GET|PUT
    /snapshots/{snapshot_id}/capture/fixtures/{index}.ply`
    -> capture fixture meshes (e.g. the robot gripper)
"""

import asyncio
import os
import uuid
from typing import Annotated, List, Tuple

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Request,
    UploadFile,
)
from fastapi.responses import JSONResponse
from pymongo.errors import PyMongoError

from apps.catalog.models import User
from utility import ensure_file, read_upload_limited
from .auth import get_current_active_user
from .access import load_snapshot
from .catalog_common import (
    compute_snapshot_etag,
    get_snapshots_col,
    now_iso,
)
from .change_log import log_change
from .snapshot_images import (
    PHOTO_EXTENSION,
    PHOTO_MEDIA_TYPE,
    ImageTooLarge,
    UnreadableImage,
    compress_and_save_jpeg,
    open_upload_photo,
    photo_filename,
)
from logging_setup import get_logger
from .snapshot_common import (
    CHANGED_MEANWHILE,
    OptionalUser,
    _mesh_etag,
    _write_bytes,
    fixture_folders,
    fixture_path,
    snapshot_file_not_modified,
    snapshot_file_response,
)


log = get_logger(__name__)

router = APIRouter()


_ALLOWED_PHOTO_TYPES = frozenset({
    'image/jpeg',
    'image/png',
    'image/webp',
})


_LEGACY_PHOTO_EXTENSION = '.webp'


def _resolve_preview_path(request: Request, snapshot_id: str) -> str:
    """Return path to snapshot_previews/{snapshot_id}.webp."""
    return os.path.join(
        request.app.snapshot_preview_dir,
        f'{snapshot_id}.webp',
    )


def _photo_dir(request: Request, snapshot_id: str) -> str:
    return os.path.join(request.app.snapshot_photos_dir, snapshot_id)


def _photo_path(request: Request, snapshot_id: str, index: int) -> str:
    if index < 0:
        raise HTTPException(status_code=400, detail='index must be >= 0')
    return os.path.join(
        _photo_dir(request, snapshot_id),
        photo_filename(index),
    )


def _legacy_photo_path(request: Request, snapshot_id: str, index: int) -> str:
    return os.path.join(
        _photo_dir(request, snapshot_id),
        f'{index}{_LEGACY_PHOTO_EXTENSION}',
    )


def _resolve_photo_path(
    request: Request,
    snapshot_id: str,
    index: int,
) -> Tuple[str, str]:
    jpg_path = _photo_path(request, snapshot_id, index)
    if os.path.exists(jpg_path):
        return jpg_path, PHOTO_MEDIA_TYPE
    legacy_path = _legacy_photo_path(request, snapshot_id, index)
    if os.path.exists(legacy_path):
        return legacy_path, 'image/webp'
    raise HTTPException(status_code=404, detail='Photo not found')


def _list_photo_indices(request: Request, snapshot_id: str) -> List[int]:
    directory = _photo_dir(request, snapshot_id)
    if not os.path.isdir(directory):
        return []
    indices: set[int] = set()
    for name in os.listdir(directory):
        stem, ext = os.path.splitext(name)
        if (ext in (PHOTO_EXTENSION, _LEGACY_PHOTO_EXTENSION) and
                stem.isdigit()):
            indices.add(int(stem))
    return sorted(indices)


def _count_photos(request: Request, snapshot_id: str) -> int:
    return len(_list_photo_indices(request, snapshot_id))


async def refresh_snapshot_photo_count(
    request: Request,
    snapshot_id: str,
    snapshot_doc=None,
) -> int:
    """Count photos on disk; update Mongo and optional in-memory doc."""
    count = _count_photos(request, snapshot_id)
    snapshots = await get_snapshots_col(request)
    try:
        await snapshots.update_one(
            {'_id': snapshot_id},
            {'$set': {'photo_count': count}},
        )
    except PyMongoError:
        log.exception('refresh_snapshot_photo_count DB error')
    if snapshot_doc is not None:
        snapshot_doc['photo_count'] = count
    return count


async def _sync_photo_count(request: Request, snapshot_id: str) -> int:
    return await refresh_snapshot_photo_count(request, snapshot_id)


@router.get(
    '/snapshots/{snapshot_id}/capture/fixtures/{index}.ply',
    summary='Capture fixture mesh (e.g. the robot gripper; decision 7.7)',
)
async def get_snapshot_capture_fixture(
    request: Request,
    current_user: OptionalUser,
    snapshot_id: str,
    index: int,
):
    """
    Serve ``capture.fixtures[index].file`` (``capture/<snapshot_id>/
    fixtures/<i>.ply`` under ``SNAPSHOT_CAPTURE_DIR``), only from the folder of
    this snapshot or of one it corrects. Fixtures are capture context, never
    the component: no derivation reads them.
    """
    doc = (await load_snapshot(request, current_user, snapshot_id)).record
    fixtures = ((doc.get('capture') or {}).get('fixtures')) or []
    if index < 0 or index >= len(fixtures):
        raise HTTPException(status_code=404, detail='Fixture not found')
    parts = fixture_path(fixtures[index].get('file'))
    path = os.path.join(request.app.snapshot_capture_dir, *parts)
    if len(parts) < 2 or parts[0] not in await fixture_folders(request, doc) \
            or not os.path.isfile(path):
        raise HTTPException(status_code=404, detail='Fixture file not found')
    etag = _mesh_etag(path)
    return snapshot_file_not_modified(request, etag) or snapshot_file_response(
        path, media_type='model/ply', etag=etag,
        filename=f'{snapshot_id}_fixture_{index}.ply')


@router.put(
    '/snapshots/{snapshot_id}/capture/fixtures/{index}.ply',
    summary='Upload or replace a capture fixture mesh of a draft',
)
async def put_snapshot_capture_fixture(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    snapshot_id: str,
    index: int,
    fixture_file: UploadFile = File(..., description='Binary PLY mesh file'),
    label: str = Form(..., min_length=1, max_length=100,
                      description='what the fixture is, e.g. end_effector'),
):
    """
    Store ``capture/<snapshot_id>/fixtures/<i>.ply`` and record it as
    ``capture.fixtures[index]``: an existing entry is replaced, the next free
    index adds one. The server sets the path. ``capture`` is frozen on a
    published snapshot (409), like its geometry. No derivation reads a
    fixture, so none runs.
    """
    label = label.strip()
    if not label:
        raise HTTPException(status_code=400, detail='label must not be blank')
    if not (fixture_file.filename or '').lower().endswith('.ply'):
        raise HTTPException(status_code=400,
                            detail='Fixture file must be a .ply file')

    doc = (await load_snapshot(
        request, current_user, snapshot_id, 'upload_geometry', files=True,
        frozen=True)).record
    stored = (doc.get('capture') or {}).get('fixtures')
    fixtures = list(stored or [])
    if index < 0 or index > len(fixtures):
        raise HTTPException(
            status_code=400,
            detail=f'index {index} out of range; snapshot has '
                   f'{len(fixtures)} fixture(s), the next one is '
                   f'{len(fixtures)}')

    raw = await read_upload_limited(
        fixture_file, request.app.geometry_upload_limit_bytes)
    if raw[:3] != b'ply':
        raise HTTPException(
            status_code=400,
            detail='Invalid PLY file (expected ASCII or binary PLY header)')

    # an entry taken out by a PATCH moves the later ones down but not their
    # files: never write over the file of another entry
    others = {f.get('file') for i, f in enumerate(fixtures) if i != index}
    number = index
    while f'capture/{snapshot_id}/fixtures/{number}.ply' in others:
        number += 1
    directory = os.path.join(request.app.snapshot_capture_dir, snapshot_id,
                             'fixtures')
    # written under another name first: the file in place changes only after the
    # record took the upload, never under a snapshot published meanwhile
    target = os.path.join(directory, f'{number}.ply')
    upload = f'{target}.{uuid.uuid4().hex}.tmp'

    fixtures[index:index + 1] = [
        {'label': label, 'file': f'capture/{snapshot_id}/fixtures/{number}.ply'}]
    updated = {**doc, 'lastmodified': now_iso(),
               'capture': {**(doc.get('capture') or {}), 'fixtures': fixtures}}
    updated['etag'] = compute_snapshot_etag(updated)
    try:
        os.makedirs(directory, exist_ok=True)
        await asyncio.to_thread(_write_bytes, upload, raw)
        # only on the state that was read: not after a publish, nor over the
        # entry of an upload or a PATCH that came in between
        result = await request.app.mongodb_component_snapshots.update_one(
            {'_id': snapshot_id, 'status': doc.get('status'),
             'etag': doc.get('etag')},
            {'$set': {key: updated[key]
                      for key in ('capture', 'lastmodified', 'etag')}})
        if result.matched_count == 0:
            raise HTTPException(status_code=409, detail=CHANGED_MEANWHILE)
        os.replace(upload, target)
    except OSError:
        log.exception('put_snapshot_capture_fixture write')
        raise HTTPException(status_code=500,
                            detail='Failed to save fixture file')
    finally:
        if os.path.exists(upload):
            os.remove(upload)
    await log_change(request, 'snapshot', doc, updated,
                     by_user_id=current_user.id, cause='patch',
                     at=updated['lastmodified'])
    return JSONResponse(
        status_code=200,
        content={
            'snapshot_id': snapshot_id,
            'index': index,
            'size_bytes': len(raw),
            'fixtures': fixtures,
        },
    )


@router.get(
    '/snapshots/{snapshot_id}/preview',
    summary='Rendered catalog preview (webp)',
)
async def get_snapshot_preview(
    request: Request,
    current_user: OptionalUser,
    snapshot_id: str,
):
    """Serve snapshot_previews/{snapshot_id}.webp only."""
    await load_snapshot(request, current_user, snapshot_id)
    path = ensure_file(_resolve_preview_path(request, snapshot_id))
    etag = _mesh_etag(path)
    return snapshot_file_not_modified(request, etag) or snapshot_file_response(
        path, media_type='image/webp', etag=etag,
        filename=f'{snapshot_id}.webp')


@router.get(
    '/snapshots/{snapshot_id}/photos',
    summary='List occupied photo slot indices for a snapshot',
)
async def list_snapshot_photos(
    request: Request,
    current_user: OptionalUser,
    snapshot_id: str,
):
    """Return sorted slot indices and count from disk (one directory read)."""
    await load_snapshot(request, current_user, snapshot_id)
    indices = _list_photo_indices(request, snapshot_id)
    return JSONResponse(
        status_code=200,
        content={'indices': indices, 'count': len(indices)},
    )


@router.get(
    '/snapshots/{snapshot_id}/photos/{index}',
    summary='Get user-uploaded photo for snapshot',
)
async def get_snapshot_photo(
    request: Request,
    current_user: OptionalUser,
    snapshot_id: str,
    index: int,
):
    await load_snapshot(request, current_user, snapshot_id)
    path, media_type = _resolve_photo_path(request, snapshot_id, index)
    path = ensure_file(path)
    etag = _mesh_etag(path)
    return snapshot_file_not_modified(request, etag) or snapshot_file_response(
        path, media_type=media_type, etag=etag,
        filename=os.path.basename(path))


@router.put(
    '/snapshots/{snapshot_id}/photos/{index}',
    summary='Upload or replace user photo for snapshot',
)
async def put_snapshot_photo(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    snapshot_id: str,
    index: int,
    photo: UploadFile = File(..., description='JPEG, PNG, or WebP image'),
):
    """
    Accept up to upload limit; store JPEG scaled/compressed to max output.
    """
    loaded = await load_snapshot(
        request, current_user, snapshot_id, 'add_photo', files=True,
        frozen=False)
    # a withdrawn version, or any version of a withdrawn element, takes no
    # new photo, for an admin as well: the state refuses (8.190)
    if (loaded.identity or {}).get('withdrawn'):
        raise HTTPException(status_code=409,
                            detail='The component is withdrawn.')
    if loaded.record.get('status') == 'withdrawn':
        raise HTTPException(status_code=409,
                            detail='This snapshot is withdrawn.')

    content_type = (photo.content_type or '').split(';', 1)[0].strip().lower()
    if content_type not in _ALLOWED_PHOTO_TYPES:
        raise HTTPException(
            status_code=400,
            detail=(
                'Unsupported image type; allowed: '
                'image/jpeg, image/png, image/webp'
            ),
        )

    raw = await read_upload_limited(
        photo,
        request.app.snapshot_photo_upload_limit_bytes,
    )

    # decoding and encoding are CPU work: off the event loop, as the evidence
    # path does (S5); sniffed and size-checked before any pixel is decoded (S6)
    try:
        image = await asyncio.to_thread(open_upload_photo, raw)
    except ImageTooLarge as exc:
        raise HTTPException(status_code=413, detail=str(exc))
    except UnreadableImage as exc:
        # our own fixed texts, none with data from the file: the user reads
        # why (too much EXIF metadata, too many scans, not an image)
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception:
        raise HTTPException(status_code=400, detail='Invalid image file')

    directory = _photo_dir(request, snapshot_id)
    os.makedirs(directory, exist_ok=True)
    dest = _photo_path(request, snapshot_id, index)
    legacy = _legacy_photo_path(request, snapshot_id, index)

    try:
        size_bytes, width, height = await asyncio.to_thread(
            compress_and_save_jpeg,
            image,
            dest,
            max_bytes=request.app.snapshot_photo_max_output_bytes,
            max_long_edge_px=request.app.snapshot_photo_max_long_edge_px,
        )
    except UnreadableImage as exc:
        # a fault of the file in an image step (convert, resize, encode): a
        # 400, and a line in the log, since a fault of the server (a
        # MemoryError, a broken decoder) looks the same from outside
        log.warning('put_snapshot_photo image step', exc_info=True)
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception:
        log.exception('put_snapshot_photo encode')
        raise HTTPException(
            status_code=500,
            detail='Failed to process image',
        )

    if os.path.exists(legacy):
        try:
            os.remove(legacy)
        except OSError:
            log.warning('put_snapshot_photo legacy remove', exc_info=True)

    count = await _sync_photo_count(request, snapshot_id)
    return JSONResponse(
        status_code=200,
        content={
            'snapshot_id': snapshot_id,
            'index': index,
            'photo_count': count,
            'format': 'jpeg',
            'size_bytes': size_bytes,
            'width': width,
            'height': height,
        },
    )


@router.delete(
    '/snapshots/{snapshot_id}/photos/{index}',
    summary='Delete user photo slot for snapshot',
)
async def delete_snapshot_photo(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    snapshot_id: str,
    index: int,
):
    await load_snapshot(
        request, current_user, snapshot_id, 'delete_photo', files=True,
        frozen=False)

    removed = False
    for path in (
        _photo_path(request, snapshot_id, index),
        _legacy_photo_path(request, snapshot_id, index),
    ):
        if os.path.exists(path):
            try:
                os.remove(path)
                removed = True
            except OSError:
                log.exception('delete_snapshot_photo')
                raise HTTPException(
                    status_code=500,
                    detail='Failed to delete photo file',
                )

    if not removed:
        raise HTTPException(status_code=404, detail='Photo not found')

    count = await _sync_photo_count(request, snapshot_id)
    return JSONResponse(
        status_code=200,
        content={
            'snapshot_id': snapshot_id,
            'index': index,
            'photo_count': count,
        },
    )
