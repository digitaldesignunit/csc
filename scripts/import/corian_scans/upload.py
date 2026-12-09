#!/usr/bin/env python3
"""
Upload the scan photo and the capture details of every Corian panel
(``mineral_composite_panels``) that ``prepare.py`` found, through the API.

Per panel, on its first version (v0, or the correction that replaced it):

* the photo (``<manifest dir>/photos/<id>.jpg``) into slot 0, only when the
  snapshot has no photo yet (a contributor or moderator of the dataset may
  add a photo to a published snapshot, 3.2.2); the server re-encodes it;
* the capture fields that are still empty (a moderator fills a frozen
  capture field of a published snapshot once, 8.123 a): ``method``
  (photogrammetry: one calibrated top view), ``device`` (camera make and
  model from the EXIF of the raw photo), ``software`` (the scanner and its
  version), ``captured_at`` (EXIF capture time, in UTC) and ``notes`` (how the
  outline was taken, with scan batch, raw photo and dataset). A field that
  holds another value is reported, never overwritten;
* with ``--photo-credit TEXT``: the snapshot's photo credit, if it has none.

``--replace-photo`` puts the photo into slot 0 even when the snapshot has a
photo there (the server replaces it); it needs ``--only``, so it cannot
overwrite photos across the dataset by accident.

Without ``--apply`` nothing is written: the run prints what it would do.
Running it again changes nothing that is already there.

Sign-in: ``CSC_TOKEN`` (a bearer token), else the script asks for user name
and password. The account must moderate the dataset (or be an admin).

Usage::

    conda run -n csc python scripts/import/corian_scans/upload.py \\
        --server https://api.2ndchances.build
    # the same with --apply to write
"""

from __future__ import annotations

import argparse
import getpass
import json
import os
import sys
import time
from typing import Any, Dict, List, Optional, Tuple

import requests

CLIENT = 'catalog-import/0.1'   # a client the server knows (8.11)
DATASET = 'mineral_composite_panels'
MATERIAL = 'mineral_composite'
SOFTWARE = 'cscscan 0.0.1.6 (DDU, TU Darmstadt), OpenCV contour detection'
METHOD = 'photogrammetry'


class Api:
    def __init__(self, server: str, token: str):
        self.server = server.rstrip('/')
        self.http = requests.Session()
        self.http.headers.update({'Authorization': f'Bearer {token}',
                                  'X-CSC-Client': CLIENT})

    def call(self, method: str, path: str, **kwargs) -> requests.Response:
        for attempt in range(5):
            try:
                response = self.http.request(
                    method, self.server + path, timeout=120, **kwargs)
            except requests.ConnectionError as exc:
                print(f'  connection problem ({exc}); retrying')
                time.sleep(2 + 2 * attempt)
                continue
            if response.status_code == 429:
                wait = float(response.headers.get('Retry-After') or 10)
                print(f'  rate limited; waiting {wait:.0f} s')
                time.sleep(wait)
                continue
            return response
        raise SystemExit(f'giving up on {method} {path}')

    def get(self, path: str, **params) -> Any:
        response = self.call('GET', path, params=params)
        if response.status_code != 200:
            raise SystemExit(f'GET {path}: {response.status_code} '
                             f'{response.text[:300]}')
        return response.json()


def sign_in(server: str) -> str:
    token = os.environ.get('CSC_TOKEN')
    if token:
        return token
    username = input('username: ').strip()
    password = getpass.getpass('password: ')
    response = requests.post(
        server.rstrip('/') + '/auth/token',
        data={'username': username, 'password': password},
        headers={'X-CSC-Client': CLIENT}, timeout=60)
    if response.status_code != 200:
        raise SystemExit(f'sign-in failed: {response.status_code}')
    return response.json()['access_token']


def first_version(api: Api, identity_id: str) -> Optional[Dict[str, Any]]:
    """v0, or the correction that took its place (follows superseded_by)."""
    rows = api.get(f'/identities/{identity_id}/snapshots')
    by_id = {row['_id']: row for row in rows}
    v0 = next((row for row in rows if row.get('version') == 0), None)
    seen = set()
    while v0 is not None and v0.get('superseded_by') \
            and v0['superseded_by'] in by_id and v0['_id'] not in seen:
        seen.add(v0['_id'])
        v0 = by_id[v0['superseded_by']]
    if v0 is None:
        return None
    return api.get(f'/snapshots/{v0["_id"]}')


def empty(value: Any) -> bool:
    return value in (None, '', [], {})


def device_of(exif: Dict[str, Optional[str]]) -> Optional[str]:
    make = (exif.get('make') or '').strip()
    model = (exif.get('model') or '').strip()
    if model and make and model.upper().startswith(make.split()[0].upper()):
        return model                       # "NIKON D7100", not the make twice
    return ' '.join(p for p in (make, model) if p) or None


def wanted_capture(entry: Dict[str, Any]) -> Dict[str, Any]:
    exif = entry.get('exif') or {}
    notes = ('Top view photo on the DDU scan table (working area 1500 x 1500 '
             'mm): lens calibrated with a chessboard, photo undistorted and '
             'warped to the working area; outline = largest outer contour '
             '(Otsu threshold, Ramer-Douglas-Peucker simplification), '
             'identity from the QR label. '
             f'Scan batch {entry.get("batch")}, photo {entry.get("raw_photo")}'
             f', dataset {entry.get("dataset")}.')
    out = {'method': METHOD, 'device': device_of(exif),
           'software': SOFTWARE, 'captured_at': exif.get('captured_at'),
           'notes': notes}
    return {k: v for k, v in out.items() if not empty(v)}


def capture_patch(stored: Optional[Dict[str, Any]],
                  wanted: Dict[str, Any]) -> Tuple[Dict[str, Any], List[str]]:
    """The fields to fill, and the ones that already hold another value."""
    stored = stored or {}
    fill, clash = {}, []
    for key, value in wanted.items():
        have = stored.get(key)
        if empty(have):
            fill[key] = value
        elif key == 'captured_at' and str(have)[:19] == str(value)[:19]:
            continue
        elif have != value:
            clash.append(f'{key}: has {have!r}, would be {value!r}')
    return fill, clash


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    parser.add_argument('--server', required=True)
    parser.add_argument('--manifest', default=os.path.join(
        os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', '.dev',
        'corian_scans', 'manifest.json'))
    parser.add_argument('--only', action='append', default=[],
                        metavar='ID', help='only this component (repeatable)')
    parser.add_argument('--limit', type=int, default=0,
                        help='stop after this many components')
    parser.add_argument('--no-photos', action='store_true')
    parser.add_argument('--no-capture', action='store_true')
    parser.add_argument('--replace-photo', action='store_true',
                        help='replace the photo in slot 0 (needs --only)')
    parser.add_argument('--photo-credit', metavar='TEXT',
                        help='photo credit text, set where none is given')
    parser.add_argument('--photo-credit-url', metavar='URL')
    parser.add_argument('--apply', action='store_true',
                        help='write; without it the run only reports')
    args = parser.parse_args(argv)
    if args.replace_photo and not args.only:
        parser.error('--replace-photo needs --only')

    manifest_path = os.path.abspath(args.manifest)
    with open(manifest_path, encoding='utf-8') as handle:
        manifest = json.load(handle)
    base = os.path.dirname(manifest_path)
    panels: Dict[str, Dict[str, Any]] = manifest['panels']
    ids = sorted(panels)
    if args.only:
        ids = [i for i in ids if i in set(args.only)]
    if args.limit:
        ids = ids[:args.limit]

    api = Api(args.server, sign_in(args.server))
    mode = 'APPLY' if args.apply else 'DRY RUN'
    print(f'{mode}: {len(ids)} components from {manifest_path}')
    counts = {'photo': 0, 'photo_skip': 0, 'capture': 0, 'capture_skip': 0,
              'credit': 0, 'clash': 0, 'refused': 0, 'error': 0}

    for n, identity_id in enumerate(ids, 1):
        entry = panels[identity_id]
        response = api.call('GET', f'/identities/{identity_id}')
        if response.status_code != 200:
            print(f'{identity_id}: GET {response.status_code}; skipped')
            counts['refused'] += 1
            continue
        identity = response.json()
        tag = f'#{identity.get("catalog_number")} {identity_id}'
        if identity.get('dataset') != DATASET \
                or identity.get('material') != MATERIAL:
            print(f'{tag}: not a {DATASET} panel; skipped')
            counts['refused'] += 1
            continue
        if identity.get('withdrawn'):
            print(f'{tag}: withdrawn; skipped')
            counts['refused'] += 1
            continue
        v0 = first_version(api, identity_id)
        if v0 is None:
            print(f'{tag}: no v0; skipped')
            counts['refused'] += 1
            continue
        sid = v0['_id']

        # photo -------------------------------------------------------------
        if not args.no_photos:
            have = api.get(f'/snapshots/{sid}/photos').get('indices') or []
            if have and not (args.replace_photo and 0 in have):
                counts['photo_skip'] += 1
            else:
                path = os.path.join(base, entry['photo'])
                if not args.apply:
                    verb = 'replace slot 0 with' if have else 'upload'
                    print(f'{tag}: would {verb} {entry["photo"]} '
                          f'({entry["bytes"] // 1024} KB)')
                    counts['photo'] += 1
                else:
                    with open(path, 'rb') as handle:
                        response = api.call(
                            'PUT', f'/snapshots/{sid}/photos/0',
                            files={'photo': (f'{identity_id}.jpg', handle,
                                             'image/jpeg')})
                    if response.status_code == 200:
                        counts['photo'] += 1
                    else:
                        counts['error'] += 1
                        print(f'{tag}: photo {response.status_code} '
                              f'{response.text[:300]}')

        # capture and credit --------------------------------------------------
        body: Dict[str, Any] = {}
        if not args.no_capture:
            fill, clash = capture_patch(v0.get('capture'),
                                        wanted_capture(entry))
            for line in clash:
                print(f'{tag}: capture {line}')
            counts['clash'] += len(clash)
            if fill:
                body['capture'] = fill
            else:
                counts['capture_skip'] += 1
        if args.photo_credit and empty(v0.get('photo_credit')):
            credit = {'text': args.photo_credit}
            if args.photo_credit_url:
                credit['url'] = args.photo_credit_url
            body['photo_credit'] = credit
        if body:
            if not args.apply:
                print(f'{tag}: would set {json.dumps(body)}')
                counts['capture'] += 'capture' in body
                counts['credit'] += 'photo_credit' in body
            else:
                response = api.call('PATCH', f'/snapshots/{sid}', json=body)
                if response.status_code == 200:
                    counts['capture'] += 'capture' in body
                    counts['credit'] += 'photo_credit' in body
                else:
                    counts['error'] += 1
                    print(f'{tag}: patch {response.status_code} '
                          f'{response.text[:300]}')
        if n % 50 == 0:
            print(f'  {n}/{len(ids)}')

    verb = 'written' if args.apply else 'to write'
    print(f'{verb}: photos {counts["photo"]} (already had one: '
          f'{counts["photo_skip"]}), captures {counts["capture"]} (nothing '
          f'to fill: {counts["capture_skip"]}), credits {counts["credit"]}; '
          f'clashes {counts["clash"]}, skipped {counts["refused"]}, '
          f'errors {counts["error"]}')
    return 1 if counts['error'] else 0


if __name__ == '__main__':
    sys.exit(main())
