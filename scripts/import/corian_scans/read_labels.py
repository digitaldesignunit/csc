#!/usr/bin/env python3
"""
Read the QR label (the component id) of every scan photo with the reader the
scanner itself used: ``qreader`` (a YOLO detector and pyzbar), from the
virtual environment of the ``cscscan`` clone, with its cached model weights.
OpenCV alone reads almost none of these small labels. Reads only; writes one
JSON file, ``{photo file name: [ids read]}``, for ``prepare.py --labels``.

The scanner's environment is Python 3.9; run this script with a Python 3.9
interpreter and point ``--site-packages`` at that environment's packages
(they are added to the import path, nothing is installed)::

    <python 3.9> scripts/import/corian_scans/read_labels.py \\
        --cscscan E:/source/repos/cscscan \\
        --site-packages E:/source/repos/cscscan/.venv/Lib/site-packages

As in the scanner, each photo is warped to the working area and the centre
1500 x 1500 px are searched first, then the whole area.
"""

from __future__ import annotations

import argparse
import glob
import json
import os
import sys
import uuid

WORK_MM = 1500.0
PPI = 96.0
MM_PER_INCH = 25.4
CROP_PX = 1500


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    parser.add_argument('--cscscan', required=True)
    parser.add_argument('--site-packages', required=True,
                        help="the cscscan environment's site-packages")
    parser.add_argument('--out', default=os.path.join(
        os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', '.dev',
        'corian_scans', 'labels.json'))
    parser.add_argument('photos', nargs='*',
                        help='only these photo file names')
    args = parser.parse_args()

    sys.path.insert(0, args.site_packages)
    import cv2
    from qreader import QReader

    datasets = os.path.join(args.cscscan, 'src', 'cscscan', 'sheets',
                            'inputdata', 'datasets')
    photos = {}
    for ds in sorted(os.listdir(datasets)):
        if os.path.isdir(os.path.join(datasets, ds)):
            for path in sorted(glob.glob(os.path.join(
                    datasets, ds, f'{ds}_undist', '*.jpg'))):
                photos[os.path.basename(path)] = (ds, path)
    names = sorted(photos)
    if args.photos:
        names = [n for n in names if n in set(args.photos)]

    reader = QReader(model_size='s', min_confidence=0.5)
    side = int((WORK_MM / MM_PER_INCH) * PPI)
    xforms = {}
    out = {}
    for i, name in enumerate(names, 1):
        ds, path = photos[name]
        if ds not in xforms:
            fs = cv2.FileStorage(os.path.join(datasets, ds,
                                              f'{ds}_xform.yml'),
                                 cv2.FILE_STORAGE_READ)
            xforms[ds] = fs.getNode('XFORM').mat()
            fs.release()
        warped = cv2.warpPerspective(cv2.imread(path), xforms[ds],
                                     (side, side))
        h, w = warped.shape[:2]
        crop = warped[int(h / 2 - CROP_PX / 2):int(h / 2 + CROP_PX / 2),
                      int(w / 2 - CROP_PX / 2):int(w / 2 + CROP_PX / 2)]
        ids = []
        for image in (crop, warped):
            try:
                values = reader.detect_and_decode(
                    image, return_detections=False, is_bgr=True)
            except Exception:                     # a failed read is no id
                values = ()
            for value in values or ():
                try:
                    ids.append(str(uuid.UUID((value or '').strip())))
                except ValueError:
                    pass
            if ids:
                break
        out[name] = sorted(set(ids))
        if i % 50 == 0:
            print(f'  {i}/{len(names)}', flush=True)

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, 'w', encoding='utf-8') as handle:
        json.dump(out, handle, indent=1, sort_keys=True)
    read = sum(1 for v in out.values() if v)
    print(f'{len(out)} photos, a label read on {read}; {args.out}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
