"""Link a cut piece to the component it was cut from, after the fact.

A piece recorded without its parent (the parent's id was not found when the
piece was catalogued) is a root: it has no ``parent_identities``, its own
origin, and the parent stays in circulation. ``parent_identities`` is derived
(no client may set it), so this script makes the one database write the API
cannot, and leaves the rest to the API, which applies its own rules:

1. Database: the child gets ``parent_identities: [<parent>]`` (lastmodified
   renewed, one change-log entry, cause ``migration``). Nothing else changes.
2. API, ``PATCH /identities/<child>`` with the inheritable units added to
   ``inherited_fields``: the child takes the parent's origin, material, trade
   name, ... (re-inherit, I17; logged; the properties follow).
3. API, ``PATCH /snapshots/<child v0>`` with its own ``effective_from`` (the
   same value) and, with ``--capture-method`` / ``--capture-notes``, the empty
   capture fields: the server derives the parent's exit (``split`` at the
   child's first published date, I18, 8.8; logged as ``derived_exit``).

Checks before any write: both components exist and are not withdrawn, the
child has no parent yet, the parent is no descendant of the child, both share
the material, the child's v0 is published, and the parent has no exit other
than a server-set split.

A dry run by default; ``--apply`` writes. Step 1 needs the database (``--uri``
or MONGO_URI), steps 2 and 3 the API (``--server``; ``CSC_TOKEN`` or user name
and password, an account that moderates the child's dataset, or an admin).
Run again after a failure: a step that is done is skipped.

    python scripts/db_maintenance/link_parent.py --uri <mongodb uri> \\
        --server https://api.2ndchances.build \\
        --child <piece id> --parent <panel id> \\
        --capture-method manual --capture-notes "Measured by hand."
    # the same with --apply to write
"""
from __future__ import annotations

import argparse
import copy
import getpass
import json
import os
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

_REPO = Path(__file__).resolve().parents[2]
_BACKEND = os.getenv('CSC_BACKEND_DIR') or str(_REPO / 'src' / 'backend')
sys.path.insert(0, _BACKEND)

import requests  # noqa: E402

from apps.catalog.history import diff  # noqa: E402
from apps.catalog.vocab import INHERIT_UNITS  # noqa: E402

CLIENT = 'catalog-import/0.1'   # a client the server knows (8.11)
PUBLISHED = ('published', 'withdrawn')


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime(
        '%Y-%m-%dT%H:%M:%S.%f') + 'Z'


def v0_of(db, identity_id: str) -> Optional[Dict[str, Any]]:
    """v0, or the correction that took its place."""
    rows = {s['_id']: s for s in db['component_snapshots'].find(
        {'identity_id': identity_id})}
    v0 = next((s for s in rows.values() if s.get('version') == 0), None)
    seen = set()
    while v0 is not None and v0.get('superseded_by') in rows \
            and v0['_id'] not in seen:
        seen.add(v0['_id'])
        v0 = rows[v0['superseded_by']]
    return v0


def descendants(db, root: str) -> set:
    found, frontier = set(), [root]
    while frontier:
        rows = db['component_identities'].find(
            {'parent_identities': {'$in': frontier}}, {'_id': 1})
        frontier = [r['_id'] for r in rows if r['_id'] not in found]
        found.update(frontier)
    return found


def check(db, child_id: str, parent_id: str) -> List[str]:
    """Reasons not to link; empty when the link may be made (or is made)."""
    problems = []
    identities = db['component_identities']
    child = identities.find_one({'_id': child_id})
    parent = identities.find_one({'_id': parent_id})
    if child is None:
        return [f'child {child_id} not found']
    if parent is None:
        return [f'parent {parent_id} not found']
    if child_id == parent_id:
        problems.append('child and parent are the same component')
    for role, doc in (('child', child), ('parent', parent)):
        if doc.get('withdrawn'):
            problems.append(f'the {role} is withdrawn')
    have = child.get('parent_identities') or []
    if have and have != [parent_id]:
        problems.append(f'the child already has parents {have}')
    if parent_id in descendants(db, child_id):
        problems.append('the parent descends from the child (a cycle)')
    if child.get('material') != parent.get('material'):
        problems.append(f'material differs: child {child.get("material")}, '
                        f'parent {parent.get("material")}')
    v0 = v0_of(db, child_id)
    if v0 is None or v0.get('status') not in PUBLISHED:
        problems.append('the child has no published v0')
    exit_ = parent.get('exit')
    if exit_ and not (exit_.get('kind') == 'split'
                      and exit_.get('recorded_by_user_id') is None):
        problems.append(f'the parent has an exit of its own: {exit_}')
    return problems


def link(db, child_id: str, parent_id: str, apply: bool) -> str:
    identities = db['component_identities']
    before = identities.find_one({'_id': child_id})
    if (before.get('parent_identities') or []) == [parent_id]:
        return 'step 1: already linked'
    if not apply:
        return f'step 1: would set parent_identities = [{parent_id}]'
    after = copy.deepcopy(before)
    after['parent_identities'] = [parent_id]
    stamp = now_iso()
    after['lastmodified'] = stamp
    result = identities.replace_one(
        {'_id': child_id, 'lastmodified': before.get('lastmodified')}, after)
    if not result.matched_count:
        raise SystemExit('step 1: the child changed meanwhile; run again')
    db['change_log'].insert_one({
        '_id': str(uuid.uuid4()), 'record_kind': 'identity',
        'record_id': child_id, 'identity_id': child_id, 'at': stamp,
        'by_user_id': None, 'cause': 'migration',
        'source_record_id': parent_id,
        'changes': diff('identity', before, after)})
    return 'step 1: linked'


# API -------------------------------------------------------------------------
def sign_in(server: str) -> requests.Session:
    token = os.environ.get('CSC_TOKEN')
    if not token:
        username = input('username: ').strip()
        password = getpass.getpass('password: ')
        response = requests.post(
            server.rstrip('/') + '/auth/token',
            data={'username': username, 'password': password},
            headers={'X-CSC-Client': CLIENT}, timeout=60)
        if response.status_code != 200:
            raise SystemExit(f'sign-in failed: {response.status_code}')
        token = response.json()['access_token']
    http = requests.Session()
    http.headers.update({'Authorization': f'Bearer {token}',
                         'X-CSC-Client': CLIENT})
    return http


def call(http, method: str, url: str, **kwargs) -> Dict[str, Any]:
    response = http.request(method, url, timeout=120, **kwargs)
    if response.status_code != 200:
        raise SystemExit(f'{method} {url}: {response.status_code} '
                         f'{response.text[:400]}')
    return response.json()


def api_steps(db, server: str, http: Optional[requests.Session],
              child_id: str, method: Optional[str], notes: Optional[str],
              apply: bool) -> List[str]:
    out = []
    child = db['component_identities'].find_one({'_id': child_id})
    units = [u for u in INHERIT_UNITS
             if u not in (child.get('inherited_fields') or [])]
    v0 = v0_of(db, child_id)
    capture = v0.get('capture') or {}
    fill = {k: v for k, v in (('method', method), ('notes', notes))
            if v and not capture.get(k)}
    snapshot_body: Dict[str, Any] = {'effective_from': v0['effective_from']}
    if fill:
        snapshot_body['capture'] = fill
    if not apply:
        wanted = (child.get('inherited_fields') or []) + units
        out.append(f'step 2: would PATCH /identities/{child_id} '
                   f'{json.dumps({"inherited_fields": wanted})}'
                   if units else 'step 2: every unit is inherited already')
        out.append(f'step 3: would PATCH /snapshots/{v0["_id"]} '
                   f'{json.dumps(snapshot_body)}')
        return out
    base = server.rstrip('/')
    if units:
        call(http, 'PATCH', f'{base}/identities/{child_id}',
             json={'inherited_fields':
                   (child.get('inherited_fields') or []) + units})
        out.append(f'step 2: re-inherited {", ".join(units)}')
    else:
        out.append('step 2: every unit is inherited already')
    call(http, 'PATCH', f'{base}/snapshots/{v0["_id"]}', json=snapshot_body)
    out.append(f'step 3: patched v0 {v0["_id"]} '
               f'({", ".join(snapshot_body)})')
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--uri', default=os.getenv('MONGO_URI'))
    parser.add_argument('--db', default='csc')
    parser.add_argument('--server', required=True,
                        help='API base, e.g. https://api.2ndchances.build')
    parser.add_argument('--child', required=True)
    parser.add_argument('--parent', required=True)
    parser.add_argument('--capture-method',
                        help='fill the child v0 capture.method if empty')
    parser.add_argument('--capture-notes',
                        help='fill the child v0 capture.notes if empty')
    parser.add_argument('--apply', action='store_true',
                        help='write (default: a dry run)')
    args = parser.parse_args()
    if not args.uri:
        print('--uri (or MONGO_URI) is required', file=sys.stderr)
        return 2
    from pymongo import MongoClient
    db = MongoClient(args.uri)[args.db]
    problems = check(db, args.child, args.parent)
    if problems:
        for line in problems:
            print(f'refused: {line}')
        return 1
    mode = 'APPLY' if args.apply else 'DRY RUN'
    print(f'{mode}: child {args.child} --> parent {args.parent}')
    # signed in before the database write: no link without its API steps
    http = sign_in(args.server) if args.apply else None
    print(link(db, args.child, args.parent, args.apply))
    for line in api_steps(db, args.server, http, args.child,
                          args.capture_method, args.capture_notes,
                          args.apply):
        print(line)
    if args.apply:
        parent = db['component_identities'].find_one({'_id': args.parent})
        child = db['component_identities'].find_one({'_id': args.child})
        print(f'parent exit: {json.dumps(parent.get("exit"))}')
        print(f'child inherited_from: {child.get("inherited_from")}, '
              f'origin kind: {(child.get("origin") or {}).get("kind")}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
