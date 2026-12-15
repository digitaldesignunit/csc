"""The geometry files of a published snapshot are frozen, also against a publish
that comes in between the check of a route and its write: an upload goes to a
temporary name and replaces the file only after the record took it on the state
that was read; a delete takes the marker first. Only the status counts, never the
etag, since the two resolutions of one mesh are uploaded at the same time."""

from __future__ import annotations

import os
import pathlib

import numpy as np
import pytest
import trimesh
from pymongo.errors import AutoReconnect, PyMongoError

from apps.catalog.api import snapshot_common, snapshot_meshes, snapshot_point_clouds
from apps.catalog.migration06.steps import CUTOVER_STEPS, Context, run
from support import iid, seed_05_catalog

BEAM = iid('beam')
CHANGED = 'The snapshot changed meanwhile; reload.'


def mesh_bytes(seed):
    return trimesh.creation.box(extents=(seed + 1, 1, 1)).export(file_type='ply')


def cloud_bytes(seed):
    points = np.random.default_rng(seed).random((300, 3)) * 100
    return trimesh.PointCloud(points).export(file_type='ply')


KINDS = {
    'mesh': {
        'url': lambda sid, resolution='reduced': f'/snapshots/{sid}/meshes/0/{resolution}',
        'field': 'mesh_file', 'make': mesh_bytes, 'env': 'SNAPSHOT_MESHES_DIR',
        'file': lambda sid, resolution='reduced': pathlib.Path(
            os.environ['SNAPSHOT_MESHES_DIR']) / sid / '0' / f'{resolution}.ply',
        'marker': lambda doc: doc.get('mesh_ply_resolutions')},
    'cloud': {
        'url': lambda sid, resolution='reduced': f'/snapshots/{sid}/point_clouds/0.ply',
        'field': 'point_cloud_file', 'make': cloud_bytes,
        'env': 'SNAPSHOT_POINT_CLOUDS_DIR',
        'file': lambda sid, resolution='reduced': pathlib.Path(
            os.environ['SNAPSHOT_POINT_CLOUDS_DIR']) / sid / '0.ply',
        'marker': lambda doc: doc.get('point_cloud_files')},
}
kinds = pytest.mark.parametrize('kind', sorted(KINDS))


@pytest.fixture
def story(api, db, member_headers):
    seed_05_catalog(db)
    run(Context(db=db, files=False, log=lambda _m: None), CUTOVER_STEPS)
    contributor, _ = member_headers({'dbu_zirkus': ['contributor']})
    return {'api': api, 'db': db, 'c': contributor}


def draft(story):
    mesh = trimesh.creation.box(extents=(300, 200, 150))
    thin = np.random.default_rng(0).random((10, 3)) * 100
    geometry = {'meshes': [{'vertices': mesh.vertices.tolist(),
                            'faces': mesh.faces.tolist()}],
                'point_clouds': [{'points': thin.tolist()}], 'proxies': []}
    response = story['api'].post(f'/identities/{BEAM}/snapshots',
                                 json={'geometry': geometry}, headers=story['c'])
    assert response.status_code == 201, response.text
    return response.json()['_id']


def put(story, kind, sid, data, resolution='reduced'):
    k = KINDS[kind]
    return story['api'].put(
        k['url'](sid, resolution), headers=story['c'],
        files={k['field']: ('x.ply', data, 'application/octet-stream')})


def delete(story, kind, sid, resolution='reduced'):
    return story['api'].delete(KINDS[kind]['url'](sid, resolution),
                               headers=story['c'])


def stored(story, sid):
    return story['db']['component_snapshots'].find_one({'_id': sid})


def unchanged(story, sid, before):
    """Everything of the record but the status that the test set itself."""
    return ({k: v for k, v in stored(story, sid).items() if k != 'status'}
            == {k: v for k, v in before.items() if k != 'status'})


def folder(kind, sid):
    return pathlib.Path(os.environ[KINDS[kind]['env']]) / sid


def leftovers(kind, sid):
    return sorted(str(p) for p in folder(kind, sid).rglob('*.tmp'))


def patch_write(monkeypatch, write):
    """``write`` replaces the byte writer of the routes (``snapshot_common`` now,
    the route modules before the code moved there)."""
    real = snapshot_common._write_bytes
    for module in (snapshot_common, snapshot_meshes, snapshot_point_clouds):
        monkeypatch.setattr(module, '_write_bytes',
                            lambda path, data: write(real, path, data),
                            raising=False)


def publish_during_write(monkeypatch, story, sid):
    def write(real, path, data):
        story['db']['component_snapshots'].update_one(
            {'_id': sid}, {'$set': {'status': 'published'}})
        real(path, data)
    patch_write(monkeypatch, write)


def publish_after_check(monkeypatch, story, sid):
    """The status turns to published right after the route loaded the snapshot."""
    for module in (snapshot_meshes, snapshot_point_clouds):
        real = module.load_snapshot

        async def load(*args, _real=real, **kwargs):
            loaded = await _real(*args, **kwargs)
            story['db']['component_snapshots'].update_one(
                {'_id': sid}, {'$set': {'status': 'published'}})
            return loaded
        monkeypatch.setattr(module, 'load_snapshot', load)


# UPLOAD ------------------------------------------------------------------------
@kinds
def test_a_publish_in_between_stores_no_first_file(story, monkeypatch, kind):
    sid = draft(story)
    before = stored(story, sid)
    publish_during_write(monkeypatch, story, sid)
    reply = put(story, kind, sid, KINDS[kind]['make'](1))
    assert reply.status_code == 409 and reply.json()['detail'] == CHANGED, reply.text
    assert not KINDS[kind]['file'](sid).exists()
    assert not folder(kind, sid).exists()           # the folder of the upload went too
    assert unchanged(story, sid, before)


@kinds
def test_a_publish_in_between_keeps_a_marked_file_and_its_record(story, monkeypatch, kind):
    """The re-upload of a marked file changes nothing in the record, so the
    status is the only thing that can refuse it."""
    sid = draft(story)
    assert put(story, kind, sid, KINDS[kind]['make'](1)).status_code == 200
    before = stored(story, sid)
    assert KINDS[kind]['marker'](before)
    publish_during_write(monkeypatch, story, sid)
    reply = put(story, kind, sid, KINDS[kind]['make'](2))
    assert reply.status_code == 409 and reply.json()['detail'] == CHANGED, reply.text
    assert KINDS[kind]['file'](sid).read_bytes() == KINDS[kind]['make'](1)
    assert leftovers(kind, sid) == []
    assert unchanged(story, sid, before)


def test_a_publish_in_between_keeps_the_other_resolution_too(story, monkeypatch):
    sid = draft(story)
    assert put(story, 'mesh', sid, mesh_bytes(1), 'detailed').status_code == 200
    before = stored(story, sid)
    publish_during_write(monkeypatch, story, sid)
    assert put(story, 'mesh', sid, mesh_bytes(2), 'reduced').status_code == 409
    assert not KINDS['mesh']['file'](sid, 'reduced').exists()
    assert KINDS['mesh']['file'](sid, 'detailed').read_bytes() == mesh_bytes(1)
    assert unchanged(story, sid, before)


@kinds
def test_a_snapshot_deleted_in_between_answers_404_and_leaves_nothing(story, monkeypatch, kind):
    sid = draft(story)
    publish = story['db']['component_snapshots']

    def write(real, path, data):
        publish.delete_one({'_id': sid})
        real(path, data)
    patch_write(monkeypatch, write)
    reply = put(story, kind, sid, KINDS[kind]['make'](1))
    assert reply.status_code == 404, reply.text
    assert not folder(kind, sid).exists()


@kinds
def test_the_upload_leaves_no_temporary_file(story, kind):
    sid = draft(story)
    assert put(story, kind, sid, KINDS[kind]['make'](1)).status_code == 200
    assert put(story, kind, sid, KINDS[kind]['make'](2)).status_code == 200
    assert KINDS[kind]['file'](sid).read_bytes() == KINDS[kind]['make'](2)
    assert leftovers(kind, sid) == []


def test_two_resolutions_uploaded_at_once_both_succeed(story, monkeypatch):
    """The second upload completes inside the first: the etag moved meanwhile,
    which must not refuse the first (only the status does)."""
    sid = draft(story)
    inner = {}

    def write(real, path, data):
        if os.path.basename(path).startswith('detailed') and not inner:
            inner['reply'] = put(story, 'mesh', sid, mesh_bytes(2), 'reduced')
        real(path, data)
    patch_write(monkeypatch, write)
    reply = put(story, 'mesh', sid, mesh_bytes(1), 'detailed')
    assert inner['reply'].status_code == 200, inner['reply'].text
    assert reply.status_code == 200, reply.text
    doc = stored(story, sid)
    assert doc['mesh_ply_resolutions'] == {'0': ['reduced', 'detailed']}
    assert KINDS['mesh']['file'](sid, 'detailed').read_bytes() == mesh_bytes(1)
    assert KINDS['mesh']['file'](sid, 'reduced').read_bytes() == mesh_bytes(2)
    from apps.catalog.etag import compute_snapshot_etag
    assert doc['etag'] == compute_snapshot_etag(doc)
    assert leftovers('mesh', sid) == []


# DELETE ------------------------------------------------------------------------
@kinds
def test_a_publish_in_between_keeps_the_file_of_a_delete(story, monkeypatch, kind):
    sid = draft(story)
    assert put(story, kind, sid, KINDS[kind]['make'](1)).status_code == 200
    before = stored(story, sid)
    publish_after_check(monkeypatch, story, sid)
    reply = delete(story, kind, sid)
    assert reply.status_code == 409 and reply.json()['detail'] == CHANGED, reply.text
    assert KINDS[kind]['file'](sid).read_bytes() == KINDS[kind]['make'](1)
    assert KINDS[kind]['marker'](stored(story, sid))
    assert unchanged(story, sid, before)


def test_a_publish_in_between_keeps_an_unmarked_file_of_a_delete(story, monkeypatch):
    sid = draft(story)
    path = KINDS['mesh']['file'](sid)
    path.parent.mkdir(parents=True)
    path.write_bytes(mesh_bytes(1))
    before = stored(story, sid)
    publish_after_check(monkeypatch, story, sid)
    reply = delete(story, 'mesh', sid)
    assert reply.status_code == 409 and reply.json()['detail'] == CHANGED, reply.text
    assert path.read_bytes() == mesh_bytes(1)
    assert unchanged(story, sid, before)


def test_a_delete_of_an_unmarked_file_still_removes_it_and_leaves_the_record(story):
    sid = draft(story)
    path = KINDS['mesh']['file'](sid)
    path.parent.mkdir(parents=True)
    path.write_bytes(mesh_bytes(1))
    before = stored(story, sid)
    assert delete(story, 'mesh', sid).status_code == 200
    assert not path.exists()
    after = stored(story, sid)         # the derivation runs, the marker and the etag do not move
    for key in ('mesh_ply_resolutions', 'etag', 'lastmodified'):
        assert after.get(key) == before.get(key)


def test_a_delete_of_a_marked_file_that_is_gone_takes_the_marker(story):
    sid = draft(story)
    assert put(story, 'mesh', sid, mesh_bytes(1)).status_code == 200
    KINDS['mesh']['file'](sid).unlink()
    reply = delete(story, 'mesh', sid)
    assert reply.status_code == 200 and reply.json()['mesh_ply_resolutions'] == {}
    assert stored(story, sid).get('mesh_ply_resolutions') == {}
    assert delete(story, 'mesh', sid).status_code == 404


def test_a_delete_of_a_cloud_that_is_gone_still_answers_404(story):
    sid = draft(story)
    assert put(story, 'cloud', sid, cloud_bytes(1)).status_code == 200
    KINDS['cloud']['file'](sid).unlink()
    assert delete(story, 'cloud', sid).status_code == 404
    assert stored(story, sid)['point_cloud_files'] == [0]


@kinds
def test_a_snapshot_deleted_in_between_answers_404_to_a_delete(story, monkeypatch, kind):
    sid = draft(story)
    assert put(story, kind, sid, KINDS[kind]['make'](1)).status_code == 200
    for module in (snapshot_meshes, snapshot_point_clouds):
        real = module.load_snapshot

        async def load(*args, _real=real, **kwargs):
            loaded = await _real(*args, **kwargs)
            story['db']['component_snapshots'].delete_one({'_id': sid})
            return loaded
        monkeypatch.setattr(module, 'load_snapshot', load)
    assert delete(story, kind, sid).status_code == 404


# THE DATABASE -------------------------------------------------------------------
class Broken:
    """The snapshot collection, except that the marker update fails."""

    def __init__(self, real, error):
        self._real, self._error = real, error

    def __getattr__(self, name):
        return getattr(self._real, name)

    async def find_one_and_update(self, *_args, **_kwargs):
        raise self._error


@kinds
@pytest.mark.parametrize('error, code', [(AutoReconnect('gone'), 503),
                                         (PyMongoError('x'), 500)])
def test_a_database_error_leaves_no_file_and_no_temporary_file(
        story, app, monkeypatch, kind, error, code):
    sid = draft(story)
    monkeypatch.setattr(app, 'mongodb_component_snapshots',
                        Broken(app.mongodb_component_snapshots, error))
    reply = put(story, kind, sid, KINDS[kind]['make'](1))
    assert reply.status_code == code, reply.text
    assert not folder(kind, sid).exists()
    assert not KINDS[kind]['marker'](stored(story, sid))


@kinds
def test_a_database_error_keeps_the_file_of_a_delete(story, app, monkeypatch, kind):
    sid = draft(story)
    assert put(story, kind, sid, KINDS[kind]['make'](1)).status_code == 200
    monkeypatch.setattr(app, 'mongodb_component_snapshots',
                        Broken(app.mongodb_component_snapshots, AutoReconnect('gone')))
    assert delete(story, kind, sid).status_code == 503
    assert KINDS[kind]['file'](sid).read_bytes() == KINDS[kind]['make'](1)
