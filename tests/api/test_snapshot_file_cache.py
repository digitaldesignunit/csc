"""
The routes that serve a file of a snapshot send one set of headers (decision
8.200): ``Cache-Control: private, max-age=300``, ``Vary: Authorization`` and an
``ETag``, a 200 and a 304 alike. A 304 answers only a caller who may read the
file: the access check runs first.

Covered: the photo, the preview, the capture fixture, the mesh of each
resolution (PLY and OBJ), the inline mesh preview, the point cloud (file and
inline), the proxy mesh and the deviation map. The list of photos is JSON, not
a file, and is left alone.
"""

from __future__ import annotations

import os

import pytest
import trimesh

from apps.catalog.geometry_runner import derive_and_store_sync
from apps.catalog.geometry_stages import STAGES, Env
from apps.catalog.migration06.steps import CUTOVER_STEPS, Context, run
from evidence_samples import png_bytes
from support import iid, seed_05_catalog, sid

BEAM = iid('beam')
V1 = sid('beam', 1)
CACHE = 'private, max-age=300'


@pytest.fixture
def world(api, db, auth_headers, member_headers):
    seed_05_catalog(db)
    run(Context(db=db, files=False, log=lambda _m: None), CUTOVER_STEPS)
    contributor, _ = member_headers({'dbu_zirkus': ['contributor']})
    moderator, _ = member_headers({'dbu_zirkus': ['moderator']})
    return {'api': api, 'db': db, 'c': contributor, 'm': moderator,
            'other': auth_headers('user')}


def _ply(extents=(300, 200, 150)):
    return trimesh.creation.box(extents=extents).export(file_type='ply')


def _vary(response):
    return {v.strip().lower() for v in response.headers['vary'].split(',')}


def _draft_with_every_file(world):
    """A draft of the author's, with a photo, a mesh, a point cloud, a capture
    fixture, a preview, a fitted proxy and its deviation maps."""
    api, db = world['api'], world['db']
    mesh = trimesh.creation.box(extents=(300, 200, 150))
    geometry = {'meshes': [{'vertices': mesh.vertices.tolist(),
                            'faces': mesh.faces.tolist()}],
                'point_clouds': [{'points': (mesh.vertices * 0.5).tolist()},
                                 {'points': (mesh.vertices * 0.4).tolist()}],
                'proxies': []}
    made = api.post(f'/identities/{BEAM}/snapshots', json={'geometry': geometry},
                    headers=world['c'])
    assert made.status_code == 201, made.text
    snapshot_id = made.json()['_id']

    photo = api.put(f'/snapshots/{snapshot_id}/photos/0',
                    files={'photo': ('p.png', png_bytes(), 'image/png')},
                    headers=world['c'])
    assert photo.status_code == 200, photo.text
    mesh_file = api.put(
        f'/snapshots/{snapshot_id}/meshes/0/reduced',
        files={'mesh_file': ('m.ply', _ply(), 'application/octet-stream')},
        headers=world['c'])
    assert mesh_file.status_code == 200, mesh_file.text
    cloud = api.put(
        f'/snapshots/{snapshot_id}/point_clouds/0.ply',
        files={'point_cloud_file': ('c.ply', _ply((10, 20, 30)),
                                    'application/octet-stream')},
        headers=world['c'])
    assert cloud.status_code == 200, cloud.text

    snapshot = db['component_snapshots'].find_one({'_id': snapshot_id})
    identity = db['component_identities'].find_one({'_id': BEAM})
    env = Env(meshes_dir=os.environ['SNAPSHOT_MESHES_DIR'],
              point_clouds_dir=os.environ['SNAPSHOT_POINT_CLOUDS_DIR'],
              preview_dir=os.environ['SNAPSHOT_PREVIEW_DIR'])
    outcome = derive_and_store_sync(
        db['component_snapshots'], snapshot, identity, env,
        os.environ['SNAPSHOT_PROXIES_DIR'], STAGES)
    assert not outcome.errors, outcome.errors

    os.makedirs(os.environ['SNAPSHOT_PREVIEW_DIR'], exist_ok=True)
    with open(os.path.join(os.environ['SNAPSHOT_PREVIEW_DIR'],
                           f'{snapshot_id}.webp'), 'wb') as handle:
        handle.write(b'RIFF0000WEBPVP8 ')
    fixtures = os.path.join(os.environ['SNAPSHOT_CAPTURE_DIR'], snapshot_id,
                            'fixtures')
    os.makedirs(fixtures, exist_ok=True)
    with open(os.path.join(fixtures, '0.ply'), 'wb') as handle:
        handle.write(_ply((5, 5, 5)))
    db['component_snapshots'].update_one(
        {'_id': snapshot_id},
        {'$set': {'capture': {'fixtures': [
            {'file': f'capture/{snapshot_id}/fixtures/0.ply'}]}}})
    return snapshot_id


def _routes(world, snapshot_id):
    """The file routes of the draft: name, url."""
    db = world['db']
    proxy = db['component_snapshots'].find_one(
        {'_id': snapshot_id})['geometry']['proxies'][0]
    assert proxy['deviation_maps']['faces']['+z']
    base = f'/snapshots/{snapshot_id}'
    return [
        ('photo', f'{base}/photos/0'),
        ('preview', f'{base}/preview'),
        ('capture fixture', f'{base}/capture/fixtures/0.ply'),
        ('mesh, reduced PLY', f'{base}/meshes/0/reduced'),
        ('mesh, reduced OBJ', f'{base}/meshes/0/reduced?format=obj'),
        ('mesh preview, inline PLY', f'{base}/meshes/0/preview'),
        ('mesh preview, inline OBJ', f'{base}/meshes/0/preview?format=obj'),
        ('point cloud, file', f'{base}/point_clouds/0.ply'),
        ('point cloud, inline', f'{base}/point_clouds/1.ply'),
        ('proxy mesh PLY', f'{base}/proxies/0/mesh'),
        ('proxy mesh OBJ', f'{base}/proxies/0/mesh?format=obj'),
        ('deviation map', f'{base}/proxies/0/faces/%2Bz'),
    ]


def _each(world, snapshot_id, check):
    """Run ``check(name, url)`` for every route; the routes that fail, by name
    (one failure does not hide the others)."""
    failed = {}
    for name, url in _routes(world, snapshot_id):
        try:
            check(name, url)
        except (AssertionError, KeyError) as exc:
            failed[name] = f'{type(exc).__name__} {exc}'
    assert not failed, failed


def test_every_file_route_sends_the_three_headers_on_a_200(world):
    snapshot_id = _draft_with_every_file(world)

    def check(name, url):
        got = world['api'].get(url, headers=world['c'])
        assert got.status_code == 200, got.text[:200]
        assert got.headers['cache-control'] == CACHE
        assert 'authorization' in _vary(got)
        assert got.headers['etag'].startswith('"')
    _each(world, snapshot_id, check)


def test_every_file_route_answers_304_with_the_same_headers(world):
    snapshot_id = _draft_with_every_file(world)

    def check(name, url):
        first = world['api'].get(url, headers=world['c'])
        again = world['api'].get(
            url, headers={**world['c'], 'If-None-Match': first.headers['etag']})
        assert again.status_code == 304
        assert again.content == b''
        assert again.headers['etag'] == first.headers['etag']
        assert again.headers['cache-control'] == CACHE
        assert 'authorization' in _vary(again)
        other = world['api'].get(url, headers={**world['c'],
                                               'If-None-Match': '"not-it"'})
        assert other.status_code == 200
    _each(world, snapshot_id, check)


def test_the_etag_matches_in_a_list_and_in_its_weak_form(world):
    snapshot_id = _draft_with_every_file(world)
    url = f'/snapshots/{snapshot_id}/photos/0'
    etag = world['api'].get(url, headers=world['c']).headers['etag']
    for header in (f'W/{etag}', f'"x", {etag}', '*'):
        got = world['api'].get(url, headers={**world['c'],
                                             'If-None-Match': header})
        assert got.status_code == 304, header


def test_the_access_check_runs_before_a_304(world):
    """A caller who may not read the file gets the refusal, with the ETag of
    the owner in hand: an anonymous one a 401 or 403, a signed-in one without
    access a 403, never a 304."""
    snapshot_id = _draft_with_every_file(world)

    def check(name, url):
        etag = world['api'].get(url, headers=world['c']).headers['etag']
        for who in ({}, world['other']):
            got = world['api'].get(url, headers={**who,
                                                 'If-None-Match': etag})
            assert got.status_code in (401, 403), got.status_code
            assert 'etag' not in got.headers
    _each(world, snapshot_id, check)


def test_a_public_component_serves_its_files_to_an_anonymous_caller(world):
    """The published snapshot of a public component: the photo, the preview and
    the mesh preview answer an anonymous caller with the headers, and a 304 to
    the ETag."""
    api, db = world['api'], world['db']
    db['component_identities'].update_one({'_id': BEAM},
                                          {'$set': {'is_public': True}})
    photo = api.put(f'/snapshots/{V1}/photos/0',
                    files={'photo': ('p.png', png_bytes(), 'image/png')},
                    headers=world['c'])
    assert photo.status_code == 200, photo.text
    os.makedirs(os.environ['SNAPSHOT_PREVIEW_DIR'], exist_ok=True)
    with open(os.path.join(os.environ['SNAPSHOT_PREVIEW_DIR'],
                           f'{V1}.webp'), 'wb') as handle:
        handle.write(b'RIFF0000WEBPVP8 ')
    for url in (f'/snapshots/{V1}/photos/0', f'/snapshots/{V1}/preview',
                f'/snapshots/{V1}/meshes/0/preview'):
        first = api.get(url)
        assert first.status_code == 200, url
        assert first.headers['cache-control'] == CACHE, url
        assert 'authorization' in _vary(first), url
        again = api.get(url, headers={'If-None-Match': first.headers['etag']})
        assert again.status_code == 304, url
        assert again.headers['cache-control'] == CACHE, url
        assert 'authorization' in _vary(again), url
        assert again.headers['etag'] == first.headers['etag'], url


def test_a_replaced_photo_has_another_etag(world):
    snapshot_id = _draft_with_every_file(world)
    url = f'/snapshots/{snapshot_id}/photos/0'
    before = world['api'].get(url, headers=world['c']).headers['etag']
    changed = world['api'].put(
        f'/snapshots/{snapshot_id}/photos/0',
        files={'photo': ('p.png', png_bytes((200, 120)), 'image/png')},
        headers=world['c'])
    assert changed.status_code == 200, changed.text
    got = world['api'].get(url, headers={**world['c'],
                                         'If-None-Match': before})
    assert got.status_code == 200 and got.headers['etag'] != before


def test_a_withdrawn_snapshots_file_is_not_answered_with_a_304_to_a_non_member(world):
    """The component is public and then withdrawn (8.17): its files are for
    dataset members only. A member's ETag in the hands of anyone else gets the
    refusal, not a 304."""
    api, db = world['api'], world['db']
    db['component_identities'].update_one({'_id': BEAM},
                                          {'$set': {'is_public': True}})
    photo = api.put(f'/snapshots/{V1}/photos/0',
                    files={'photo': ('p.png', png_bytes(), 'image/png')},
                    headers=world['c'])
    assert photo.status_code == 200, photo.text
    url = f'/snapshots/{V1}/photos/0'
    etag = api.get(url, headers=world['c']).headers['etag']
    assert api.get(url, headers={'If-None-Match': etag}).status_code == 304
    done = api.post(f'/identities/{BEAM}/withdraw', json={'reason': 'test'},
                    headers=world['m'])
    assert done.status_code == 200, done.text
    member = api.get(url, headers={**world['c'], 'If-None-Match': etag})
    assert member.status_code == 304
    for who in ({}, world['other']):
        got = api.get(url, headers={**who, 'If-None-Match': etag})
        assert got.status_code == 403, got.text
        assert got.json()['detail'] == (
            'Withdrawn: its files are for dataset members only.')
        assert 'etag' not in got.headers
