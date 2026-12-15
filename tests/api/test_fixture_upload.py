"""The upload of a capture fixture (the robot gripper of a scan): the route
stores the file, sets the path in ``capture.fixtures`` itself, refuses a
published snapshot, and the files go with a deleted draft."""

from __future__ import annotations

import os
import pathlib

import pytest
import trimesh

from apps.catalog.api import snapshot_media
from apps.catalog.migration06.steps import CUTOVER_STEPS, Context, run
from support import iid, seed_05_catalog

BEAM = iid('beam')
CAPTURE = {'method': 'photogrammetry', 'notes': 'kept',
           'markers': [{'label': 'a', 'role': 'rig', 'point': [1, 2, 3]}]}


def ply(size):
    return trimesh.creation.box(extents=(size, 1, 1)).export(file_type='ply')


@pytest.fixture
def story(api, db, auth_headers, member_headers):
    seed_05_catalog(db)
    run(Context(db=db, files=False, log=lambda _m: None), CUTOVER_STEPS)
    contributor, _ = member_headers({'dbu_zirkus': ['contributor']})
    admin = auth_headers(role='admin')
    return {'api': api, 'db': db, 'c': contributor, 'a': admin}


def draft(story, capture=CAPTURE):
    mesh = trimesh.creation.box(extents=(300, 200, 150))
    response = story['api'].post(
        f'/identities/{BEAM}/snapshots', headers=story['c'],
        json={'capture': capture, 'geometry': {
            'meshes': [{'vertices': mesh.vertices.tolist(),
                        'faces': mesh.faces.tolist()}],
            'point_clouds': [], 'proxies': []}})
    assert response.status_code == 201, response.text
    return response.json()['_id']


def put(story, sid, index=0, data=None, label='end_effector', name='f.ply'):
    return story['api'].put(
        f'/snapshots/{sid}/capture/fixtures/{index}.ply',
        files={'fixture_file': (name, ply(5) if data is None else data)},
        data={'label': label}, headers=story['c'])


def get(story, sid, index=0):
    return story['api'].get(f'/snapshots/{sid}/capture/fixtures/{index}.ply',
                            headers=story['c'])


def stored(story, sid):
    return story['db']['component_snapshots'].find_one({'_id': sid})


def entry(sid, number=0, label='end_effector'):
    return {'label': label, 'file': f'capture/{sid}/fixtures/{number}.ply'}


def folder(sid):
    return pathlib.Path(os.environ['SNAPSHOT_CAPTURE_DIR']) / sid


def test_the_upload_records_the_fixture_and_the_snapshot_serves_it(story):
    sid = draft(story)
    before = stored(story, sid)
    reply = put(story, sid, label=' end_effector ')
    assert reply.status_code == 200, reply.text
    assert reply.json()['fixtures'] == [entry(sid)]
    assert get(story, sid).content == ply(5)
    after = stored(story, sid)
    assert after['capture'] == {**before['capture'], 'fixtures': [entry(sid)]}
    assert after['etag'] != before['etag']
    # no stage reads a fixture: nothing to derive again
    assert after['derivation_due'] == before['derivation_due']
    log = story['db']['change_log'].find_one({'record_id': sid})
    assert [c['path'] for c in log['changes']] == ['capture']


def test_a_snapshot_without_a_capture_block_takes_one(story):
    sid = draft(story, capture=None)
    assert put(story, sid).status_code == 200
    assert stored(story, sid)['capture']['fixtures'] == [entry(sid)]


def test_a_second_upload_replaces_and_the_next_index_adds(story):
    sid = draft(story)
    assert put(story, sid).status_code == 200
    assert put(story, sid, data=ply(7), label='clamp').status_code == 200
    assert put(story, sid, 1, data=ply(9)).status_code == 200
    assert stored(story, sid)['capture']['fixtures'] == [
        entry(sid, 0, 'clamp'), entry(sid, 1)]
    assert get(story, sid, 0).content == ply(7)
    assert get(story, sid, 1).content == ply(9)
    assert put(story, sid, 3).status_code == 400


def test_an_entry_never_writes_over_the_file_of_another(story):
    sid = draft(story)
    put(story, sid, 0, data=ply(5))
    put(story, sid, 1, data=ply(7), label='kept')
    reply = story['api'].patch(
        f'/snapshots/{sid}', headers=story['c'],
        json={'capture': {**CAPTURE, 'fixtures': [entry(sid, 1, 'kept')]}})
    assert reply.status_code == 200, reply.text
    assert put(story, sid, 1, data=ply(9)).status_code == 200
    assert get(story, sid, 0).content == ply(7)
    assert get(story, sid, 1).content == ply(9)


@pytest.mark.parametrize('wrong', [
    {'index': -1}, {'index': 1}, {'name': 'f.obj'}, {'data': b'not a ply'},
    {'label': '  '}])
def test_a_wrong_upload_is_refused_and_records_nothing(story, wrong):
    sid = draft(story)
    reply = put(story, sid, **wrong)
    assert reply.status_code in (400, 404), reply.text
    assert stored(story, sid)['capture']['fixtures'] == []
    assert not folder(sid).exists()


def test_a_correction_gets_its_own_file_and_publishing_freezes_it(story):
    sid = draft(story)
    put(story, sid)
    api, m = story['api'], story['a']
    assert api.post(f'/snapshots/{sid}/submit',
                    headers=story['c']).status_code == 200
    assert api.post(f'/snapshots/{sid}/publish', headers=m).status_code == 200
    assert put(story, sid, data=ply(7)).status_code == 409
    assert get(story, sid).content == ply(5)
    old = api.get(f'/snapshots/{sid}', headers=m).json()
    body = {'capture': old['capture'], 'geometry': {
        'meshes': old['geometry']['meshes'], 'point_clouds': [],
        'proxies': []}}
    new = api.post(f'/snapshots/{sid}/supersede', json=body, headers=m)
    assert new.status_code == 201, new.text
    new = new.json()['_id']
    # the draft names the file of the snapshot it corrects until its own is
    # sent, serves it, and an edit of the block keeps it
    mine = f'/snapshots/{new}/capture/fixtures/0.ply'
    assert api.get(mine, headers=m).content == ply(5)
    reply = api.patch(f'/snapshots/{new}', headers=m,
                      json={'capture': {**old['capture'], 'notes': 'edited'}})
    assert reply.status_code == 200, reply.text
    assert api.get(mine, headers=m).content == ply(5)
    reply = api.put(f'/snapshots/{new}/capture/fixtures/0.ply', headers=m,
                    files={'fixture_file': ('f.ply', ply(7))},
                    data={'label': 'end_effector'})
    assert reply.status_code == 200, reply.text
    assert stored(story, new)['capture']['fixtures'] == [entry(new)]
    assert get(story, sid).content == ply(5)


SECRET = '11111111-2222-4333-8444-555555555555'      # a piece of someone else
FOREIGN = [f'capture/{SECRET}/fixtures/0.ply', f'{SECRET}/fixtures/0.ply',
           f'capture/x/../{SECRET}/fixtures/0.ply',
           f'capture\\{SECRET}\\fixtures\\0.ply']


def secret_file():
    path = folder(SECRET) / 'fixtures'
    path.mkdir(parents=True, exist_ok=True)
    (path / '0.ply').write_bytes(ply(42))


@pytest.mark.parametrize('file', FOREIGN)
def test_a_patch_cannot_name_the_file_of_another_snapshot(story, file):
    secret_file()
    sid = draft(story)
    reply = story['api'].patch(
        f'/snapshots/{sid}', headers=story['c'],
        json={'capture': {'fixtures': [{'label': 'x', 'file': file}]}})
    assert reply.status_code == 422, reply.text
    assert stored(story, sid)['capture']['fixtures'] == []


@pytest.mark.parametrize('file', FOREIGN)
def test_a_draft_that_names_it_at_creation_does_not_serve_it(story, file):
    secret_file()
    sid = draft(story, capture={'fixtures': [{'label': 'x', 'file': file}]})
    assert get(story, sid).status_code == 404


def published(story, capture):
    sid = draft(story, capture=capture)
    for step, who in (('submit', 'c'), ('publish', 'a')):
        assert story['api'].post(f'/snapshots/{sid}/{step}',
                                 headers=story[who]).status_code == 200
    return sid


@pytest.mark.parametrize('file', FOREIGN)
def test_a_correction_that_names_it_does_not_serve_it(story, file):
    secret_file()
    old = published(story, CAPTURE)
    geometry = story['api'].get(f'/snapshots/{old}',
                                headers=story['c']).json()['geometry']
    new = story['api'].post(
        f'/snapshots/{old}/supersede', headers=story['c'],
        json={'capture': {'fixtures': [{'label': 'x', 'file': file}]},
              'geometry': {'meshes': geometry['meshes'], 'point_clouds': [],
                           'proxies': []}})
    assert new.status_code == 201, new.text
    assert get(story, new.json()['_id']).status_code == 404


@pytest.mark.parametrize('file', FOREIGN)
def test_the_one_time_fill_of_a_published_snapshot_cannot_name_it(story, file):
    """8.123 (a): an empty frozen field is filled once, by a moderator."""
    secret_file()
    sid = published(story, CAPTURE)

    def fill(name):
        return story['api'].patch(
            f'/snapshots/{sid}', headers=story['a'],
            json={'capture': {'fixtures': [{'label': 'x', 'file': name}]}})
    assert fill(file).status_code == 422
    assert stored(story, sid)['capture']['fixtures'] == []
    assert fill(f'capture/{sid}/fixtures/0.ply').status_code == 200


def test_a_plain_file_name_is_still_taken(story):
    """The capture component of Grasshopper sends ``label|file name``."""
    sid = draft(story)
    reply = story['api'].patch(
        f'/snapshots/{sid}', headers=story['c'],
        json={'capture': {'fixtures': [{'label': 'x', 'file': 'rig.ply'}]}})
    assert reply.status_code == 200, reply.text
    assert get(story, sid).status_code == 404


def test_a_publish_in_between_keeps_the_record_and_the_file(story, monkeypatch):
    sid = draft(story)
    assert put(story, sid).status_code == 200
    real = snapshot_media._write_bytes

    def publish_meanwhile(path, data):
        story['db']['component_snapshots'].update_one(
            {'_id': sid}, {'$set': {'status': 'published'}})
        real(path, data)
    monkeypatch.setattr(snapshot_media, '_write_bytes', publish_meanwhile)
    assert put(story, sid, data=ply(7), label='late').status_code == 409
    assert stored(story, sid)['capture']['fixtures'] == [entry(sid)]
    assert [f.name for f in (folder(sid) / 'fixtures').iterdir()] == ['0.ply']
    assert (folder(sid) / 'fixtures' / '0.ply').read_bytes() == ply(5)


def test_a_contributor_cannot_read_a_fixture_of_another_dataset(story):
    api, c, a = story['api'], story['c'], story['a']
    mesh = trimesh.creation.box(extents=(300, 200, 150))
    other = story['db']['component_identities'].find_one(
        {'dataset': {'$ne': 'dbu_zirkus'}, 'is_public': {'$ne': True},
         'exit': None, 'withdrawn': None})
    made = api.post(f'/identities/{other["_id"]}/snapshots', headers=a, json={
        'geometry': {'meshes': [{'vertices': mesh.vertices.tolist(),
                                 'faces': mesh.faces.tolist()}],
                     'point_clouds': [], 'proxies': []}})
    assert made.status_code == 201, made.text
    url = f'/snapshots/{made.json()["_id"]}/capture/fixtures/0.ply'
    assert api.put(url, headers=a, files={'fixture_file': ('f.ply', ply(42))},
                   data={'label': 'x'}).status_code == 200
    assert api.get(url, headers=a).content == ply(42)
    assert api.get(url, headers=c).status_code == 403
    mine = draft(story)
    path = f'capture/{made.json()["_id"]}/fixtures/0.ply'
    assert api.patch(f'/snapshots/{mine}', headers=c, json={'capture': {
        'fixtures': [{'label': 'x', 'file': path}]}}).status_code == 422
    # and one that is stored already is not served either
    story['db']['component_snapshots'].update_one(
        {'_id': mine},
        {'$set': {'capture.fixtures': [{'label': 'x', 'file': path}]}})
    assert get(story, mine).status_code == 404


def test_deleting_the_draft_removes_the_fixture_file(story):
    sid = draft(story)
    put(story, sid)
    assert folder(sid).is_dir()
    assert story['api'].delete(f'/snapshots/{sid}',
                               headers=story['c']).status_code == 200
    assert not folder(sid).exists()
