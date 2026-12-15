#!/usr/bin/env python3.13
"""
Helpers that the snapshot route modules share: the snapshot loader, the
cleanup of a snapshot's files on disk, the file ETag, the byte writer and the
parts of the mesh downloads that meshes and proxies both use.
"""

import asyncio
import hashlib
import os
import posixpath
import shutil
import uuid
from typing import Annotated, Any, List, Optional, Set

from fastapi import Depends, HTTPException, Request
from fastapi.responses import FileResponse, Response
from pymongo import ReturnDocument
from pymongo.errors import ConnectionFailure, PyMongoError

from apps.catalog.models import User
from apps.catalog.geometry_mesh_export import (
    mesh_export_media_type,
    normalize_mesh_format,
)
from .auth import get_optional_current_user
from .catalog_common import (
    compute_snapshot_etag,
    get_snapshots_col,
    not_modified_response,
    now_iso,
)
from .public_access import snapshot_file_headers
from logging_setup import get_logger


log = get_logger(__name__)


# Mesh downloads convert on the fly (OBJ) or read the file: CPU and memory
# work any anonymous caller can ask for on a public piece (S5, 8.144). Per
# user for a signed-in caller, per client address otherwise (limiter.py); the
# viewer loads a handful of files per piece, so the limit is generous. The OBJ
# conversion of a PLY above the size cap is refused: the PLY itself is served.
MESH_LIMIT_PER_MINUTE = 120
MESH_RATE = f'{MESH_LIMIT_PER_MINUTE}/minute'


CHANGED_MEANWHILE = 'The snapshot changed meanwhile; reload.'


OptionalUser = Annotated[Optional[User], Depends(get_optional_current_user)]


def _delete_snapshot_disk_assets(request: Request, snapshot_id: str) -> None:
    """Best-effort cleanup of on-disk assets for one snapshot."""
    preview_path = os.path.join(
        request.app.snapshot_preview_dir,
        f'{snapshot_id}.webp',
    )
    if os.path.exists(preview_path):
        try:
            os.remove(preview_path)
        except OSError:
            log.warning('delete snapshot preview %s', snapshot_id,
                        exc_info=True)

    for parent in (
        request.app.snapshot_photos_dir,
        request.app.snapshot_meshes_dir,
        request.app.snapshot_point_clouds_dir,
        request.app.snapshot_capture_dir,
    ):
        target = os.path.join(parent, snapshot_id)
        if os.path.isdir(target):
            try:
                shutil.rmtree(target)
            except OSError:
                log.warning('delete snapshot assets %s', target,
                            exc_info=True)


def _mesh_etag(path: str) -> str:
    """The ETag of a file on disk, quoted: its modification time (in
    nanoseconds: a replacement within the same second has another ETag) and
    its size."""
    st = os.stat(path)
    raw = f'{st.st_mtime_ns}-{st.st_size}'
    return f'"{hashlib.sha256(raw.encode()).hexdigest()[:32]}"'


def derived_etag(snapshot_doc: dict, *parts: Any) -> str:
    """The ETag of a file that is built from the snapshot's own content (an
    inline mesh, a proxy, an inline point cloud, an OBJ conversion): the
    snapshot's etag, which covers the geometry, and what picks the file."""
    raw = ':'.join([str(snapshot_doc.get('etag') or ''),
                    *(str(part) for part in parts)])
    return f'"{hashlib.sha256(raw.encode()).hexdigest()[:32]}"'


def _bare_etag(value: str) -> str:
    value = value.strip()
    if value[:2] in ('W/', 'w/'):
        value = value[2:]
    return value.strip('"')


def etag_matches(request: Request, etag: str) -> bool:
    """Does ``If-None-Match`` of the request name this ETag? A list, ``*`` and
    the weak form (a proxy that compresses turns an ETag weak) count."""
    header = request.headers.get('if-none-match')
    if not header:
        return False
    if header.strip() == '*':
        return True
    return any(_bare_etag(each) == _bare_etag(etag)
               for each in header.split(','))


def snapshot_file_not_modified(request: Request,
                               etag: str) -> Optional[Response]:
    """The 304 of a snapshot file route, with the headers of the 200, or None.
    Call it only after ``load_snapshot``: a 304 never answers a caller who may
    not read the file (8.200)."""
    if etag_matches(request, etag):
        return not_modified_response(etag, **snapshot_file_headers(etag))
    return None


def snapshot_file_response(path: str, *, media_type: str,
                           filename: Optional[str], etag: str) -> FileResponse:
    """A file of a snapshot, a download when it has a ``filename``, with
    ``Cache-Control``, ``Vary`` and ``ETag`` (8.200)."""
    return FileResponse(path, media_type=media_type, filename=filename,
                        headers=snapshot_file_headers(etag))


def _mesh_export_attachment_response(
    content: bytes,
    filename: str,
    fmt: str,
    etag: str,
) -> Response:
    return Response(
        content=content,
        media_type=mesh_export_media_type(fmt),  # type: ignore[arg-type]
        headers={
            'Content-Disposition': f'attachment; filename="{filename}"',
            **snapshot_file_headers(etag),
        },
    )


def _write_bytes(path: str, data: bytes) -> None:
    with open(path, 'wb') as handle:
        handle.write(data)


def fixture_path(file: Any) -> List[str]:
    """The parts of ``capture.fixtures[].file`` below the capture folder; the
    first one is the snapshot whose folder it names. A plain file name (what
    the Grasshopper capture component sends) is one part and names none."""
    path = str(file or '').replace('\\', '/')
    if path.startswith('capture/'):
        path = path[len('capture/'):]
    return posixpath.normpath(path).split('/')


async def fixture_folders(request: Request, snapshot: dict) -> Set[str]:
    """The snapshots whose fixture files this one may name: itself and what it
    corrects (a correction starts with the ``capture`` of the old snapshot). A
    client sets the path, so any other folder would open the files of a
    component the caller may not see."""
    snapshots = await get_snapshots_col(request)
    allowed = {snapshot['_id']}
    parent = snapshot.get('supersedes')
    while parent and parent not in allowed:
        allowed.add(parent)
        doc = await snapshots.find_one({'_id': parent}, {'supersedes': 1})
        parent = (doc or {}).get('supersedes')
    return allowed


def _http_mesh_format(format: str) -> str:
    try:
        return normalize_mesh_format(format)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


async def mark_file(request: Request, snapshot_id: str, field: str,
                    value: Any, *, present: bool, key: Optional[str] = None,
                    descending: bool = False,
                    status: Optional[str] = None) -> Any:
    """Record that a file is (or no longer is) stored, in the marker list
    ``field`` (``key``: the list under that key of a map, like
    ``mesh_ply_resolutions.<index>``), and refresh ``lastmodified`` and the
    etag. One atomic update of just that list (``$push`` guarded against a
    duplicate and sorted, or ``$pull``; an emptied key of a map is unset), so
    two uploads at once cannot overwrite each other's marker. Returns the
    marker as stored: the list, or the whole map. A repeated upload of a file
    that is marked already changes nothing: ``lastmodified`` and the etag stay
    as they are (the snapshot etag never covered file bytes; the file routes
    have their own ETag). ``status``: the status the caller read; a snapshot
    that has another one by now (published in between) is left as it is, with
    a 409, also when the marker is there already. Only the status counts, not
    the etag: two uploads of one snapshot run at once.
    """
    snapshots = await get_snapshots_col(request)
    path = field if key is None else f'{field}.{key}'
    now = now_iso()
    same = {} if status is None else {'status': status}
    try:
        if present:
            doc = await snapshots.find_one_and_update(
                {'_id': snapshot_id, path: {'$ne': value}, **same},
                {'$push': {path: {'$each': [value],
                                  '$sort': -1 if descending else 1}},
                 '$set': {'lastmodified': now}},
                return_document=ReturnDocument.AFTER)
        else:
            doc = await snapshots.find_one_and_update(
                {'_id': snapshot_id, **same},
                {'$pull': {path: value}, '$set': {'lastmodified': now}},
                return_document=ReturnDocument.AFTER)
        if doc is None:
            # the value is in the list already, the status changed, or the
            # snapshot is gone
            doc = await snapshots.find_one({'_id': snapshot_id})
            if doc is None:
                raise HTTPException(status_code=404,
                                    detail='Snapshot not found')
            if status is not None and doc.get('status') != status:
                raise HTTPException(status_code=409, detail=CHANGED_MEANWHILE)
            return doc.get(field)
        if not present and key is not None and \
                doc.get(field, {}).get(key) == []:
            await snapshots.update_one({'_id': snapshot_id, path: {'$size': 0}},
                                       {'$unset': {path: ''}})
            doc[field].pop(key, None)
        # the etag follows the content; a write that came in between has
        # its own etag, which covers this marker as well
        await snapshots.update_one(
            {'_id': snapshot_id, 'lastmodified': now},
            {'$set': {'etag': compute_snapshot_etag(doc)}})
    except ConnectionFailure:
        raise            # the 503 handler of main_fastapi.py
    except PyMongoError:
        log.exception('file marker %s of snapshot %s', field, snapshot_id)
        raise HTTPException(
            status_code=500,
            detail='Failed to update the snapshot file manifest')
    return doc.get(field)


async def ensure_status(request: Request, snapshot_id: str,
                        status: Optional[str]) -> None:
    """404 when the snapshot is gone, 409 when its status is not the one the
    caller read (the check of ``mark_file``, for a file that has no marker)."""
    snapshots = await get_snapshots_col(request)
    try:
        doc = await snapshots.find_one({'_id': snapshot_id}, {'status': 1})
    except ConnectionFailure:
        raise            # the 503 handler of main_fastapi.py
    except PyMongoError:
        log.exception('status of snapshot %s', snapshot_id)
        raise HTTPException(status_code=500,
                            detail='Failed to read the snapshot')
    if doc is None:
        raise HTTPException(status_code=404, detail='Snapshot not found')
    if doc.get('status') != status:
        raise HTTPException(status_code=409, detail=CHANGED_MEANWHILE)


def _missing_folders(directory: str) -> List[str]:
    """The folders of ``directory`` that do not exist yet, deepest first."""
    missing = []
    while directory and not os.path.isdir(directory):
        missing.append(directory)
        directory = os.path.dirname(directory)
    return missing


async def store_geometry_file(request: Request, snapshot_id: str, dest: str,
                              raw: bytes, *, status: Optional[str],
                              field: str, value: Any,
                              key: Optional[str] = None,
                              descending: bool = False, what: str) -> Any:
    """Store a geometry file of a snapshot and mark it (``mark_file``). The
    bytes go to a temporary name in the folder first; the file in place changes
    only after the record took the upload on the status that was read (409
    otherwise), never under a snapshot published meanwhile. A refused upload
    leaves no temporary file and no folder it made. Returns the marker."""
    upload = f'{dest}.{uuid.uuid4().hex}.tmp'
    directory = os.path.dirname(dest)
    made = _missing_folders(directory)
    stored = False
    try:
        os.makedirs(directory, exist_ok=True)
        await asyncio.to_thread(_write_bytes, upload, raw)
        marked = await mark_file(
            request, snapshot_id, field, value, present=True, key=key,
            descending=descending, status=status)
        os.replace(upload, dest)
        stored = True
    except OSError:
        log.exception('store %s file of snapshot %s', what, snapshot_id)
        raise HTTPException(status_code=500,
                            detail=f'Failed to save {what} file')
    finally:
        if os.path.exists(upload):
            os.remove(upload)
        if not stored:
            for folder in made:
                try:
                    os.rmdir(folder)
                except OSError:
                    break
    return marked


async def remove_geometry_file(request: Request, snapshot_id: str, path: str,
                               *, status: Optional[str], field: str,
                               value: Any, key: Optional[str] = None,
                               marked: bool = True, what: str) -> Any:
    """Remove a geometry file of a snapshot. The marker goes first, on the
    status that was read (409 otherwise): the file of a snapshot published
    meanwhile stays. ``marked=False``: the file has no marker, only the status
    is checked. Returns the marker, or None when there was none to update."""
    if marked:
        result = await mark_file(request, snapshot_id, field, value,
                                 present=False, key=key, status=status)
    else:
        await ensure_status(request, snapshot_id, status)
        result = None
    try:
        os.remove(path)
    except FileNotFoundError:
        pass
    except OSError:
        log.exception('remove %s file of snapshot %s', what, snapshot_id)
        raise HTTPException(status_code=500,
                            detail=f'Failed to delete {what} file')
    return result
