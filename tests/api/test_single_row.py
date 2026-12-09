"""
The row of ``GET /identities/{id}`` (``?expand=shallow``) also exists for a
component without a current snapshot (decision 8.202): all its published
snapshots were withdrawn (8.17). The snapshot fields are empty, the ids and
times are the component's, ``quantity`` is the recorded one (8.205). The list,
map and children routes keep their rows.
"""

from __future__ import annotations

import pytest

from apps.catalog.migration06.steps import CUTOVER_STEPS, Context, run
from support import iid, seed_05_catalog

BEAM = iid('beam')
FRAME = {'o': [0, 0, 0], 'x': [1, 0, 0], 'y': [0, 1, 0], 'z': [0, 0, 1]}
BOX = {'primitive': 'box', 'role': 'primary', 'params': {'size': [2, 1, 1]},
       'placement': FRAME, 'fit': {'method': 'authored'}}


@pytest.fixture
def world(api, db, auth_headers, member_headers):
    seed_05_catalog(db)
    run(Context(db=db, files=False, log=lambda _m: None), CUTOVER_STEPS)
    contributor, contributor_id = member_headers(
        {'dbu_zirkus': ['contributor']})
    moderator, _ = member_headers({'dbu_zirkus': ['moderator',
                                                  'contributor']})
    return {'api': api, 'db': db, 'c': contributor, 'cid': contributor_id,
            'm': moderator, 'other': auth_headers('user'),
            'material': db['component_identities'].find_one(
                {'_id': BEAM})['material']}


def _new(w, quantity=1):
    return w['api'].post('/identities', json={
        'dataset': 'dbu_zirkus', 'original_function': 'IfcWall',
        'material': w['material'],
        'origin': {'kind': 'deinstallation', 'planned': True,
                   'construction_work': {'name': 'Hall 7', 'use': 'warehouse',
                                         'year_built': 1998}},
        'snapshot': {'geometry': {'proxies': [BOX]}, 'quantity': quantity}},
        headers=w['c'])


def _published(w, quantity=1):
    made = _new(w, quantity)
    assert made.status_code == 201, made.text
    sid = made.json()['snapshot']['_id']
    assert w['api'].post(f'/snapshots/{sid}/submit',
                         headers=w['c']).status_code == 200
    done = w['api'].post(f'/snapshots/{sid}/publish?promote=1',
                         headers=w['m'])
    assert done.status_code == 200, done.text
    return made.json()['identity']['_id']


def _withdraw_current(w, identity_id):
    sid = w['db']['component_identities'].find_one(
        {'_id': identity_id})['current_snapshot_id']
    done = w['api'].post(f'/snapshots/{sid}/withdraw',
                         json={'reason': 'a wrong scan'}, headers=w['m'])
    assert done.status_code == 200, done.text


def _row(w, identity_id, headers=None):
    return w['api'].get(f'/identities/{identity_id}',
                        headers=headers if headers is not None else w['m'])


def test_a_component_without_a_current_snapshot_has_a_row(world):
    batch = _published(world, quantity=10)
    identity = world['db']['component_identities'].find_one({'_id': batch})
    before = _row(world, batch).json()
    assert before['status'] == 'published' and before['version'] == 0
    _withdraw_current(world, batch)
    identity = world['db']['component_identities'].find_one({'_id': batch})

    got = _row(world, batch)
    assert got.status_code == 200, got.text
    row = got.json()
    assert row['_id'] == batch and row['identity_id'] == batch
    assert row['current_snapshot_id'] is None
    assert row['version'] is None and row['status'] is None
    assert row['quantity'] == 10                  # the recorded one (8.205)
    assert row['catalog_number'] == identity['catalog_number']
    assert row['dataset'] == 'dbu_zirkus'
    assert row['original_function'] == 'IfcWall'
    assert row['created'] == identity['created']
    assert row['lastmodified'] == identity['lastmodified']
    assert row['origin']['planned'] is True
    assert row['fragment'] is False
    for key in ('name', 'bbx', 'color', 'location', 'frame', 'etag',
                'shape_class', 'complexity', 'effective_from'):
        assert row[key] is None, key
    assert row['has_preview'] is None
    # the other fields are those of a row with a snapshot
    assert set(before) <= set(row)


def test_the_quantity_of_a_single_piece_and_of_a_draft_only_component(world):
    single = _published(world, quantity=1)
    _withdraw_current(world, single)
    assert _row(world, single).json()['quantity'] == 1
    draft = _new(world, quantity=5).json()['identity']['_id']
    row = _row(world, draft)
    assert row.status_code == 200, row.text
    assert row.json()['current_snapshot_id'] is None
    assert row.json()['quantity'] is None     # nothing was ever published


def test_a_corrected_batch_gives_the_quantity_of_the_correction(world):
    api, db = world['api'], world['db']
    batch = _published(world, quantity=10)
    first = db['component_identities'].find_one(
        {'_id': batch})['current_snapshot_id']
    fix = api.post(f'/snapshots/{first}/supersede',
                   json={'geometry': {'proxies': [BOX]}, 'quantity': 12},
                   headers=world['c'])
    assert fix.status_code == 201, fix.text
    sid = fix.json()['_id']
    assert api.post(f'/snapshots/{sid}/submit',
                    headers=world['c']).status_code == 200
    assert api.post(f'/snapshots/{sid}/publish?promote=1',
                    headers=world['m']).status_code == 200
    assert _row(world, batch).json()['quantity'] == 12
    _withdraw_current(world, batch)
    assert _row(world, batch).json()['quantity'] == 12


def test_the_row_keeps_the_reserving_user_for_a_member(world):
    batch = _published(world, quantity=3)
    _withdraw_current(world, batch)
    world['db']['component_identities'].update_one(
        {'_id': batch}, {'$set': {'reserved': world['cid']}})
    row = _row(world, batch).json()
    assert row['is_reserved'] is True
    assert row['reserved'] == world['cid']
    assert row['reserved_by_username']


def test_who_may_not_read_the_component_gets_the_refusal(world):
    batch = _published(world, quantity=3)
    _withdraw_current(world, batch)
    for who in ({}, world['other']):
        got = _row(world, batch, headers=who)
        same = world['api'].get(f'/identities/{batch}?expand=none',
                                headers=who)
        assert got.status_code == same.status_code
        assert got.status_code in (401, 403, 404), got.text
        assert 'catalog_number' not in got.text


def test_an_anonymous_caller_of_a_public_component_gets_no_names(world):
    batch = _published(world, quantity=3)
    _withdraw_current(world, batch)
    world['db']['component_identities'].update_one(
        {'_id': batch}, {'$set': {'is_public': True,
                                  'reserved': world['cid']}})
    got = _row(world, batch, headers={})
    assert got.status_code == 200, got.text
    row = got.json()
    assert world['cid'] not in got.text
    assert 'reserved' not in row and 'reserved_by_username' not in row
    assert row['is_reserved'] is True      # the fact stays, the person goes
    assert row['current_snapshot_id'] is None


def test_the_list_routes_do_not_list_it(world):
    batch = _published(world, quantity=3)
    _withdraw_current(world, batch)
    listed = world['api'].get('/identities', params={'size': 100},
                              headers=world['m'])
    assert listed.status_code == 200, listed.text
    body = listed.json()
    rows = body
    assert batch not in {r['_id'] for r in rows}
    # a row that is listed keeps its snapshot fields
    assert rows and all(r['current_snapshot_id'] and r['version'] is not None
                        for r in rows)
