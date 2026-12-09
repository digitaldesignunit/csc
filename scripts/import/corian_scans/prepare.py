#!/usr/bin/env python3
"""
Prepare the scan photos and capture details of the Corian panels (dataset
``mineral_composite_panels``) from a local clone of the predecessor scanner
repository ``cscscan``. Reads only; writes into ``--out`` (default
``.dev/corian_scans``, gitignored).

The scanner (2024-03/04) photographed one panel at a time on a 1500 x 1500 mm
working area, undistorted the photo (chessboard calibration), warped it to the
working area (perspective matrix ``*_xform.yml``), read the QR label (a UUID,
the component id) and took the largest outer contour as the outline. The
sheet JSON it wrote (``sheets/outputdata/sheets/<uuid>.json``) does not name
its photo. This script finds the photo of every panel again:

1. For each dataset (``sheets/inputdata/datasets/<stamp>_SCANDATA``) and each
   undistorted photo, it warps the photo with the dataset's matrix and repeats
   the contour detection of ``cscscan.sheets`` (Otsu threshold, outer contours
   above 20000 px2, the largest, Ramer-Douglas-Peucker with eps 0.00025 of
   the perimeter; the parameters of ``invoke reprocessdatasets``, which wrote
   the JSONs), once as is (light panels on the dark table) and once inverted
   (dark panels on white paper), with the mean colour inside the outline.
2. It compares every photo with every sheet JSON (the JSON holds the same
   polygon, scaled to mm, and the same mean colour): first by area, sides of
   the bounding rectangle and colour, then, for the ten closest, by the whole
   outline (mean distance in mm between the two outlines, laid on each other
   by their bounding rectangles). Many panels are near twins (cut in series),
   so the outline decides. Photos and sheets are paired one to one, best
   first; a label read (``--labels``, from ``read_labels.py``, or a QR code
   OpenCV reads) decides before that, and a pair is sure only when it agrees
   with the label or, without a label, when the outline is clear.
3. It saves the undistorted photo the detection ran on, whole (not warped,
   not cropped), scaled to ``--long-edge`` pixels, as a JPEG with the camera
   make, model and capture time of the raw photo in its EXIF.

A photo that occurs in two datasets (batch 05 was processed twice) counts once:
the later dataset wins, as it did for the JSONs.

Output: ``<out>/photos/<uuid>.jpg`` and ``<out>/manifest.json`` (one entry per
panel: photo, batch, dataset, raw photo name, EXIF, match quality; doubtful
pairs and unmatched sheets at the end). Runs in the backend's ``csc`` conda
environment (OpenCV, Pillow)::

    conda run -n csc python scripts/import/corian_scans/prepare.py \\
        --cscscan E:/source/repos/cscscan
"""

from __future__ import annotations

import argparse
import glob
import json
import os
import shutil
import sys
import uuid
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo

import cv2
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

REPO_ROOT = Path(__file__).resolve().parents[3]

WORK_MM = 1500.0          # working area, both sides (cscscan default)
PPI = 96.0                # cscscan.sheets.warp_image
MM_PER_INCH = 25.4
AREA_THRESHOLD_PX = 20000.0
EPS = 0.00025
LOCAL_TZ = ZoneInfo('Europe/Berlin')   # the scan room; for EXIF without offset
# a pair is sure when the outlines lie within SURE_SHAPE mm of each other,
# the colours within SURE_COLOUR per channel, and the photo's next best sheet
# is at least SURE_MARGIN mm further off
SURE_SHAPE = 0.3
SURE_COLOUR = 2
SURE_MARGIN = 0.3
CANDIDATES = 10

EXIF_MAKE, EXIF_MODEL, EXIF_DATETIME = 271, 272, 306
EXIF_IFD = 0x8769
EXIF_DT_ORIGINAL, EXIF_OFFSET_ORIGINAL = 36867, 36881
EXIF_OFFSET_TIME = 36880

Key = Tuple[float, float, float, Tuple[int, int, int]]


# GEOMETRY --------------------------------------------------------------------
def warp(image: np.ndarray, xform: np.ndarray) -> np.ndarray:
    side = int((WORK_MM / MM_PER_INCH) * PPI)
    return cv2.warpPerspective(image, xform, (side, side))


def outline(warped: np.ndarray, invert: bool
            ) -> Tuple[np.ndarray, Tuple[int, int, int]]:
    """The largest outer contour, as cscscan found it, in the y-flipped
    image (cscscan flips before detection), and the mean RGB inside it."""
    flipped = cv2.flip(warped, 0)
    gray = cv2.cvtColor(flipped, cv2.COLOR_BGR2GRAY)
    kind = cv2.THRESH_BINARY_INV if invert else cv2.THRESH_BINARY
    _, binary = cv2.threshold(gray, 0, 255, kind + cv2.THRESH_OTSU)
    contours, hierarchy = cv2.findContours(binary, cv2.RETR_TREE,
                                           cv2.CHAIN_APPROX_NONE)
    keep = [c for i, c in enumerate(contours)
            if cv2.contourArea(c) > AREA_THRESHOLD_PX
            and hierarchy[0][i][3] == -1]
    if not keep:
        raise ValueError('no contour above the area threshold')
    cnt = max(keep, key=cv2.contourArea)
    mask = np.zeros(gray.shape, np.uint8)
    cv2.drawContours(mask, [cnt], 0, 255, -1)
    mean = cv2.mean(flipped, mask=mask)
    colour = (int(round(mean[2])), int(round(mean[1])), int(round(mean[0])))
    return cnt, colour


def polygon_area(points: List[List[float]]) -> float:
    pts = [list(p[:2]) for p in points]
    if pts[0] == pts[-1]:
        pts = pts[:-1]
    n = len(pts)
    return abs(sum(pts[i][0] * pts[(i + 1) % n][1]
                   - pts[(i + 1) % n][0] * pts[i][1]
                   for i in range(n))) / 2.0


def sides(points: np.ndarray) -> Tuple[float, float]:
    (_, _), (w, h), _ = cv2.minAreaRect(points.astype(np.float32))
    return (max(w, h), min(w, h))


def contour_key(cnt: np.ndarray, scale: float, colour: Tuple[int, int, int]
                ) -> Tuple[Key, np.ndarray]:
    peri = cv2.arcLength(cnt, True)
    approx = cv2.approxPolyDP(cnt, EPS * peri, True)
    pts = [[float(p[0][0]) * scale, float(p[0][1]) * scale] for p in approx]
    long_side, short_side = sides(np.array(pts))
    return (polygon_area(pts), long_side, short_side, colour), np.array(pts)


def sheet_key(sheet: Dict[str, Any]) -> Key:
    pts = [p[:2] for p in sheet['geometry']['polyline']]
    long_side, short_side = sides(np.array(pts))
    return (polygon_area(pts), long_side, short_side,
            tuple(int(c) for c in sheet['color']))


def colour_gap(a: Tuple[int, int, int], b: Tuple[int, int, int]) -> int:
    return max(abs(x - y) for x, y in zip(a, b))


def score(photo: Key, sheet: Key) -> float:
    return (abs(sheet[0] - photo[0]) / sheet[0]
            + abs(sheet[1] - photo[1]) / sheet[1]
            + abs(sheet[2] - photo[2]) / sheet[2]
            + colour_gap(sheet[3], photo[3]) / 255.0)


# QR --------------------------------------------------------------------------
def read_qr(warped: np.ndarray) -> Optional[str]:
    detector = cv2.QRCodeDetector()
    h, w = warped.shape[:2]
    crop = warped[max(0, h // 2 - 1500):h // 2 + 1500,
                  max(0, w // 2 - 1500):w // 2 + 1500]
    for factor in (1.0, 0.5):
        probe = crop if factor == 1.0 else cv2.resize(
            crop, None, fx=factor, fy=factor)
        try:
            value, _, _ = detector.detectAndDecode(probe)
        except cv2.error:
            continue
        if value:
            try:
                return str(uuid.UUID(value.strip()))
            except ValueError:
                pass
    return None


# EXIF ------------------------------------------------------------------------
def raw_exif(raw_path: Optional[str]) -> Dict[str, Optional[str]]:
    out: Dict[str, Optional[str]] = {
        'make': None, 'model': None, 'datetime_original': None,
        'offset': None, 'captured_at': None}
    if not raw_path or not os.path.isfile(raw_path):
        return out
    with Image.open(raw_path) as im:
        exif = im.getexif()
        sub = exif.get_ifd(EXIF_IFD)
    out['make'] = (exif.get(EXIF_MAKE) or '').strip() or None
    out['model'] = (exif.get(EXIF_MODEL) or '').strip() or None
    original = sub.get(EXIF_DT_ORIGINAL) or exif.get(EXIF_DATETIME)
    offset = sub.get(EXIF_OFFSET_ORIGINAL) or sub.get(EXIF_OFFSET_TIME)
    out['datetime_original'] = original
    out['offset'] = offset
    if original:
        local = datetime.strptime(original, '%Y:%m:%d %H:%M:%S')
        if offset:
            sign = -1 if offset.startswith('-') else 1
            hours, minutes = offset.lstrip('+-').split(':')
            tz = timezone(sign * timedelta(hours=int(hours),
                                           minutes=int(minutes)))
        else:
            tz = LOCAL_TZ
        out['captured_at'] = local.replace(tzinfo=tz).astimezone(
            timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    return out


def save_photo(undistorted: np.ndarray, dest: str, long_edge: int,
               quality: int,
               exif_src: Dict[str, Optional[str]]) -> Tuple[int, int, int]:
    """The whole undistorted photo, scaled down to ``long_edge`` pixels."""
    photo = undistorted
    factor = min(1.0, long_edge / max(photo.shape[:2]))
    if factor < 1.0:
        photo = cv2.resize(photo, None, fx=factor, fy=factor,
                           interpolation=cv2.INTER_AREA)
    image = Image.fromarray(cv2.cvtColor(photo, cv2.COLOR_BGR2RGB))
    exif = Image.Exif()
    if exif_src.get('make'):
        exif[EXIF_MAKE] = exif_src['make']
    if exif_src.get('model'):
        exif[EXIF_MODEL] = exif_src['model']
    if exif_src.get('datetime_original'):
        exif[EXIF_DATETIME] = exif_src['datetime_original']
        sub = exif.get_ifd(EXIF_IFD)
        sub[EXIF_DT_ORIGINAL] = exif_src['datetime_original']
        if exif_src.get('offset'):
            sub[EXIF_OFFSET_ORIGINAL] = exif_src['offset']
    image.save(dest, 'JPEG', quality=quality, optimize=True,
               progressive=True, exif=exif.tobytes())
    return os.path.getsize(dest), image.width, image.height


# OUTLINE DISTANCE ------------------------------------------------------------
def densify(pts: np.ndarray, n: int = 400) -> np.ndarray:
    """``n`` points evenly along the closed polygon."""
    if not np.allclose(pts[0], pts[-1]):
        pts = np.vstack([pts, pts[:1]])
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    t = np.concatenate([[0.0], np.cumsum(seg)])
    s = np.linspace(0.0, t[-1], n, endpoint=False)
    return np.column_stack([np.interp(s, t, pts[:, 0]),
                            np.interp(s, t, pts[:, 1])])


def canonical(pts: np.ndarray) -> np.ndarray:
    """The polygon centred on its minimum bounding rectangle, rectangle
    axis-parallel."""
    (cx, cy), _, angle = cv2.minAreaRect(pts.astype(np.float32))
    th = np.deg2rad(-angle)
    rot = np.array([[np.cos(th), -np.sin(th)], [np.sin(th), np.cos(th)]])
    return (pts - [cx, cy]) @ rot.T


def outline_distance(a: np.ndarray, b: np.ndarray) -> float:
    """Mean distance in mm between two outlines, the best of the four
    quarter turns and their mirrors (the rectangle fixes the rest)."""
    a = densify(canonical(a))
    b0 = densify(canonical(b))
    tree_a = cKDTree(a)
    best = float('inf')
    for k in range(4):
        th = k * np.pi / 2
        rot = np.array([[np.cos(th), -np.sin(th)],
                        [np.sin(th), np.cos(th)]])
        for b1 in (b0 @ rot.T, (b0 @ rot.T) * [1.0, -1.0]):
            d = (cKDTree(b1).query(a)[0].mean()
                 + tree_a.query(b1)[0].mean()) / 2.0
            best = min(best, float(d))
    return best


# MAIN ------------------------------------------------------------------------
_SHEETS: Dict[str, Key] = {}
_OUTLINES: Dict[str, np.ndarray] = {}


def _load_sheets(sheets_dir: str) -> None:
    for path in glob.glob(os.path.join(sheets_dir, 'outputdata', 'sheets',
                                       '*.json')):
        with open(path, encoding='utf-8') as handle:
            sheet = json.load(handle)
        _SHEETS[sheet['_id']] = sheet_key(sheet)
        _OUTLINES[sheet['_id']] = np.array(
            [p[:2] for p in sheet['geometry']['polyline']], float)


def batch_of(raw_name: str, queue_raw: str) -> Optional[str]:
    hits = glob.glob(os.path.join(queue_raw, '*', raw_name))
    return os.path.basename(os.path.dirname(hits[0])) if hits else None


def examine(job: Tuple[str, str, str, str, str, int, int]
            ) -> Tuple[str, Optional[Dict[str, Any]]]:
    """One photo: its outline (both polarities, the better one), its ranked
    candidates, its downscaled copy staged under the photo's name, its
    EXIF."""
    name, ds, path, xform_path, staging, long_edge, quality = job
    queue_raw = os.path.join(os.path.dirname(os.path.dirname(
        os.path.dirname(os.path.dirname(path)))), 'queue', 'raw')
    fs = cv2.FileStorage(xform_path, cv2.FILE_STORAGE_READ)
    xform = fs.getNode('XFORM').mat()
    fs.release()
    undistorted = cv2.imread(path)
    warped = warp(undistorted, xform)
    scale = WORK_MM / warped.shape[1]
    best = None
    for invert in (False, True):
        try:
            cnt, colour = outline(warped, invert)
        except ValueError:
            continue
        key, pts = contour_key(cnt, scale, colour)
        coarse = sorted((score(key, s), sid) for sid, s in _SHEETS.items())
        ranked = []
        for _, sid in coarse[:CANDIDATES]:
            shape = outline_distance(pts, _OUTLINES[sid])
            gap = colour_gap(key[3], _SHEETS[sid][3])
            ranked.append((round(shape + gap, 4), sid, round(shape, 4), gap))
        ranked.sort()
        if best is None or ranked[0][0] < best[0][0][0]:
            best = (ranked, key, cnt, invert)
    if best is None:
        return name, None
    ranked, key, _, invert = best
    exif = raw_exif(os.path.join(queue_raw, batch_of(name, queue_raw) or '',
                                 name))
    size, width, height = save_photo(undistorted,
                                     os.path.join(staging, name),
                                     long_edge, quality, exif)
    return name, {'dataset': ds, 'batch': batch_of(name, queue_raw),
                  'area_mm2': round(key[0], 1), 'invert': invert,
                  'ranked': ranked, 'qr': read_qr(warped), 'exif': exif,
                  'bytes': size, 'width': width, 'height': height}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    parser.add_argument('--cscscan', required=True,
                        help='root of the cscscan clone')
    parser.add_argument('--out', default=str(REPO_ROOT / '.dev' /
                                             'corian_scans'))
    parser.add_argument('--long-edge', type=int, default=2400)
    parser.add_argument('--quality', type=int, default=80)
    parser.add_argument('--workers', type=int,
                        default=max(1, (os.cpu_count() or 2) - 2))
    parser.add_argument('--limit', type=int, default=0,
                        help='stop after this many photos (a trial)')
    parser.add_argument('--labels', metavar='JSON',
                        help='ids read from the labels (read_labels.py)')
    args = parser.parse_args()
    labels: Dict[str, List[str]] = {}
    if args.labels:
        with open(args.labels, encoding='utf-8') as handle:
            labels = json.load(handle)

    sheets_dir = os.path.join(args.cscscan, 'src', 'cscscan', 'sheets')
    datasets_dir = os.path.join(sheets_dir, 'inputdata', 'datasets')
    _load_sheets(sheets_dir)
    print(f'{len(_SHEETS)} sheet JSONs')

    # the later dataset wins for a photo that occurs twice
    photos: Dict[str, Tuple[str, str]] = {}
    for ds in sorted(d for d in os.listdir(datasets_dir)
                     if os.path.isdir(os.path.join(datasets_dir, d))):
        for path in sorted(glob.glob(os.path.join(
                datasets_dir, ds, f'{ds}_undist', '*.jpg'))):
            photos[os.path.basename(path)] = (ds, path)
    names = sorted(photos)
    if args.limit:
        names = names[:args.limit]
    print(f'{len(photos)} distinct photos, reading {len(names)} with '
          f'{args.workers} workers')

    staging = os.path.join(args.out, 'staging')
    os.makedirs(staging, exist_ok=True)
    os.makedirs(os.path.join(args.out, 'photos'), exist_ok=True)
    problems: List[str] = []
    jobs = [(name, photos[name][0], photos[name][1],
             os.path.join(datasets_dir, photos[name][0],
                          f'{photos[name][0]}_xform.yml'),
             staging, args.long_edge, args.quality) for name in names]

    # 1. every photo, in parallel --------------------------------------------
    found: Dict[str, Dict[str, Any]] = {}
    with ProcessPoolExecutor(args.workers, initializer=_load_sheets,
                             initargs=(sheets_dir,)) as pool:
        for n, (name, result) in enumerate(pool.map(examine, jobs), 1):
            if result is None:
                problems.append(f'{name}: no outline')
            else:
                found[name] = result
            if n % 50 == 0:
                print(f'  {n}/{len(jobs)}')

    # 2. one to one: labels first, then best first ---------------------------
    for name, f in found.items():
        read = [i for i in labels.get(name, []) if i in _SHEETS]
        if len(read) == 1:
            f['qr'] = read[0]
        elif len(read) > 1:
            problems.append(f'{name}: several labels read {read}')
    taken_photo: Dict[str, str] = {}
    taken_sheet: Dict[str, str] = {}
    for name, f in sorted(found.items()):
        if f['qr'] in _SHEETS and f['qr'] not in taken_sheet:
            taken_photo[name], taken_sheet[f['qr']] = f['qr'], name
        elif f['qr'] in _SHEETS:
            problems.append(f'{name}: label {f["qr"]} also read on '
                            f'{taken_sheet[f["qr"]]}')
    pairs = sorted((r[0], name, r[1]) for name, f in found.items()
                   for r in f['ranked'])
    for _, name, sid in pairs:
        if name in taken_photo or sid in taken_sheet:
            continue
        taken_photo[name], taken_sheet[sid] = sid, name

    # 3. manifest and final files ---------------------------------------------
    manifest: Dict[str, Dict[str, Any]] = {}
    for name, sid in sorted(taken_photo.items()):
        f = found[name]
        own = next((r for r in f['ranked'] if r[1] == sid), None)
        others = [r[0] for r in f['ranked'] if r[1] != sid]
        shape = own[2] if own else None
        gap = own[3] if own else colour_gap(_SHEETS[sid][3], (0, 0, 0))
        margin = (others[0] - own[0]) if (own and others) else None
        area_dev = abs(_SHEETS[sid][0] - f['area_mm2']) / _SHEETS[sid][0]
        qr_ok = f['qr'] == sid if f['qr'] else None
        sure = qr_ok is True or (
            own is not None and shape <= SURE_SHAPE and gap <= SURE_COLOUR
            and (margin is None or margin >= SURE_MARGIN))
        if qr_ok is False:
            sure = False
            problems.append(f'{name}: QR {f["qr"]} but paired with {sid}')
        if not sure:
            problems.append(f'{name} -> {sid}: outline {shape} mm, colour '
                            f'gap {gap}, margin {margin}')
        shutil.copyfile(os.path.join(staging, name),
                        os.path.join(args.out, 'photos', f'{sid}.jpg'))
        manifest[sid] = {
            'raw_photo': name, 'batch': f['batch'], 'dataset': f['dataset'],
            'photo': f'photos/{sid}.jpg', 'bytes': f['bytes'],
            'width': f['width'], 'height': f['height'], 'exif': f['exif'],
            'qr': f['qr'],
            'match': {'sure': sure, 'inverted': f['invert'],
                      'outline_mm': shape, 'colour_gap': gap,
                      'margin_mm': margin, 'area_mm2': f['area_mm2'],
                      'area_deviation': round(area_dev, 6),
                      'qr_agrees': qr_ok,
                      'candidates': f['ranked'][:3]}}
    shutil.rmtree(staging, ignore_errors=True)

    missing = sorted(set(_SHEETS) - set(manifest))
    unused = sorted(set(found) - set(taken_photo))
    with open(os.path.join(args.out, 'manifest.json'), 'w',
              encoding='utf-8') as handle:
        json.dump({'created': datetime.now(timezone.utc).strftime(
                       '%Y-%m-%dT%H:%M:%SZ'),
                   'panels': manifest, 'unmatched_sheets': missing,
                   'unused_photos': unused, 'problems': problems},
                  handle, indent=1, sort_keys=True)
    sure = sum(1 for m in manifest.values() if m['match']['sure'])
    qr_read = sum(1 for m in manifest.values() if m['qr'])
    print(f'paired {len(manifest)} ({sure} sure), label read on {qr_read}, '
          f'sheets without a photo {len(missing)}, photos without a sheet '
          f'{len(unused)}, problems {len(problems)}')
    for line in problems:
        print('  ' + line)
    total = sum(m['bytes'] for m in manifest.values())
    print(f'{total / 1e6:.1f} MB of photos in {args.out}')
    return 0 if not problems and not missing else 1


if __name__ == '__main__':
    sys.exit(main())
