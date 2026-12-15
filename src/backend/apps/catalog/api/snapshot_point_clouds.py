#!/usr/bin/env python3.13
"""
Point cloud files of a snapshot.

* `GET|PUT|DELETE
    /snapshots/{snapshot_id}/point_clouds/{index}.ply`
    -> PLY file (GET falls back to inline points when no file on disk)
"""

import os
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    Request,
    UploadFile,
)
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response

from apps.catalog.models import User
from utility import read_upload_limited
from apps.catalog.geometry_mesh_export import (
    export_inline_point_cloud_ply,
    get_inline_point_cloud_primitive,
)
from .auth import get_current_active_user
from .geometry_hooks import derive_sync
from .access import load_snapshot
from .public_access import snapshot_file_headers
from logging_setup import get_logger
from .snapshot_common import (
    OptionalUser,
    _mesh_etag,
    derived_etag,
    remove_geometry_file,
    snapshot_file_not_modified,
    snapshot_file_response,
    store_geometry_file,
)


log = get_logger(__name__)

router = APIRouter()


def _point_cloud_path(
    request: Request,
    snapshot_id: str,
    index: int,
) -> str:
    return os.path.join(
        request.app.snapshot_point_clouds_dir,
        snapshot_id,
        f'{index}.ply',
    )


@router.get(
    '/snapshots/{snapshot_id}/point_clouds/{index}.ply',
    summary=(
        'Get point cloud PLY (file on disk or '
        'generated from inline points)'
    )
)
async def get_snapshot_point_cloud_ply(
    request: Request,
    current_user: OptionalUser,
    snapshot_id: str,
    index: int,
):
    """
    Serve ``point_clouds/<snapshot_id>/<index>.ply`` when present; otherwise
    build PLY from ``geometry.point_clouds[index]`` inline points.
    """
    if index < 0:
        raise HTTPException(status_code=400, detail='index must be >= 0')

    doc = (await load_snapshot(request, current_user, snapshot_id)).record
    path = _point_cloud_path(request, snapshot_id, index)
    filename = f'{snapshot_id}_point_cloud_{index}.ply'

    if os.path.isfile(path):
        etag = _mesh_etag(path)
        return snapshot_file_not_modified(request, etag)             or snapshot_file_response(
                path, media_type='model/ply', filename=filename, etag=etag)

    etag = derived_etag(doc, 'point-cloud', index)
    not_modified = snapshot_file_not_modified(request, etag)
    if not_modified is not None:
        return not_modified
    try:
        pc = get_inline_point_cloud_primitive(doc, index)
        ply_bytes = await run_in_threadpool(export_inline_point_cloud_ply, pc)
    except IndexError:
        raise HTTPException(status_code=404, detail='Point cloud not found')
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception:
        log.exception('point cloud PLY export')
        raise HTTPException(
            status_code=500,
            detail='Failed to export point cloud as PLY',
        )

    return Response(
        content=ply_bytes,
        media_type='model/ply',
        headers={
            'Content-Disposition': f'attachment; filename="{filename}"',
            **snapshot_file_headers(etag),
        },
    )


@router.put(
    '/snapshots/{snapshot_id}/point_clouds/{index}.ply',
    summary='Upload point cloud PLY for snapshot primitive',
)
async def put_snapshot_point_cloud_ply(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    snapshot_id: str,
    index: int,
    point_cloud_file: UploadFile = File(
        ...,
        description='Binary PLY point cloud file',
    ),
):
    """
    Store ``point_clouds/<snapshot_id>/<index>.ply``.

    ``index`` must match an entry in ``geometry.point_clouds``.
    """
    if index < 0:
        raise HTTPException(status_code=400, detail='index must be >= 0')

    filename = (point_cloud_file.filename or '').lower()
    if not filename.endswith('.ply'):
        raise HTTPException(
            status_code=400,
            detail='Point cloud file must be a .ply file',
        )

    doc = (await load_snapshot(
        request, current_user, snapshot_id, 'upload_geometry', files=True,
        frozen=True)).record
    point_clouds = (doc.get('geometry') or {}).get('point_clouds') or []
    if index >= len(point_clouds):
        raise HTTPException(
            status_code=400,
            detail=(
                f'index {index} out of range; snapshot has '
                f'{len(point_clouds)} point cloud primitive(s)'
            ),
        )

    raw = await read_upload_limited(
        point_cloud_file,
        request.app.geometry_upload_limit_bytes,
    )
    if len(raw) < 3 or raw[:3] != b'ply':
        raise HTTPException(
            status_code=400,
            detail='Invalid PLY file (expected ASCII or binary PLY header)',
        )

    marked = await store_geometry_file(
        request, snapshot_id, _point_cloud_path(request, snapshot_id, index),
        raw, status=doc.get('status'), field='point_cloud_files', value=index,
        what='point cloud')

    await derive_sync(request, snapshot_id)
    return JSONResponse(
        status_code=200,
        content={
            'snapshot_id': snapshot_id,
            'index': index,
            'size_bytes': len(raw),
            'point_cloud_files': marked,
        },
    )


@router.delete(
    '/snapshots/{snapshot_id}/point_clouds/{index}.ply',
    summary='Delete on-disk point cloud PLY for snapshot primitive',
)
async def delete_snapshot_point_cloud_ply(
    request: Request,
    current_user: Annotated[User, Depends(get_current_active_user)],
    snapshot_id: str,
    index: int,
):
    """Remove ``point_clouds/<snapshot_id>/<index>.ply`` when present."""
    if index < 0:
        raise HTTPException(status_code=400, detail='index must be >= 0')

    doc = (await load_snapshot(
        request, current_user, snapshot_id, 'delete_geometry', files=True,
        frozen=True)).record
    point_clouds = (doc.get('geometry') or {}).get('point_clouds') or []
    if index >= len(point_clouds):
        raise HTTPException(
            status_code=400,
            detail=(
                f'index {index} out of range; snapshot has '
                f'{len(point_clouds)} point cloud primitive(s)'
            ),
        )

    path = _point_cloud_path(request, snapshot_id, index)

    if not os.path.isfile(path):
        raise HTTPException(
            status_code=404,
            detail='Point cloud file not found'
        )

    # the marker first, on the status that was read; then the file
    marked = await remove_geometry_file(
        request, snapshot_id, path, status=doc.get('status'),
        field='point_cloud_files', value=index, what='point cloud')

    await derive_sync(request, snapshot_id)
    return JSONResponse(
        status_code=200,
        content={
            'snapshot_id': snapshot_id,
            'index': index,
            'ok': True,
            'point_cloud_files': marked,
        },
    )
