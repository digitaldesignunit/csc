# Corian scan photos and capture details

The 477 Corian panels of the dataset `mineral_composite_panels` came from the predecessor scanner `cscscan`
(2024-03/04): one top-view photo per panel on a 1500 x 1500 mm scan table, the outline taken by contour
detection, the component id read from the QR label. The outlines reached the catalog; the photos and the
details of the capture did not. These scripts add them. Background and numbers:
`docs/adr/CORIAN_SCAN_RECONCILIATION_2026-12-07.md`.

## 1. `read_labels.py` -- local, reads only

Reads the QR label of every scan photo with the scanner's own reader (`qreader` with its cached weights, from
the `cscscan` environment; OpenCV alone reads almost none of the small labels). Needs a Python 3.9 interpreter
(the `cscscan` environment's version); nothing is installed, the environment's packages are put on the import
path:

    <python 3.9> scripts/import/corian_scans/read_labels.py --cscscan <path to cscscan> \
        --site-packages <path to cscscan>/.venv/Lib/site-packages

Writes `.dev/corian_scans/labels.json` (about 20 minutes for 477 photos).

## 2. `prepare.py` -- local, reads only

Needs a clone of `cscscan` with its `sheets/inputdata` (photos, calibration, perspective matrices) and
`sheets/outputdata/sheets` (one JSON per panel). Runs in the `csc` conda environment:

    conda run -n csc python scripts/import/corian_scans/prepare.py --cscscan <path to cscscan> \
        --labels .dev/corian_scans/labels.json

For every undistorted photo it repeats the scanner's warp and contour detection (as is for light panels on the
dark table, inverted for dark panels on white paper) and pairs photos and sheet JSONs one to one by area,
bounding rectangle, mean colour and the whole outline; a label read decides. It saves the undistorted photo the
detection ran on, whole (not warped, not cropped), at 2400 px on the long edge (JPEG, quality 80, about
200 KB) with camera make, model and capture time from the raw photo.
Output in `.dev/corian_scans/` (gitignored): `photos/<component id>.jpg` and
`manifest.json` (batch, dataset, raw photo, EXIF, match quality per panel; problems and unmatched sheets at the
end). A pair is "sure" when it agrees with the label or, without a label, when the outlines lie within 0.3 mm,
the colours within 2 per channel and the next best sheet is at least 0.3 mm further off. Many panels are near
twins cut in series, so without labels a part of the pairs stays unsure. The exit code is 1 if a sheet has no
photo or a pair is not sure.

## 3. `upload.py` -- through the API

    conda run -n csc python scripts/import/corian_scans/upload.py --server <api>            # dry run
    conda run -n csc python scripts/import/corian_scans/upload.py --server <api> --apply

Per panel, on its first version: the photo into slot 0 if the snapshot has no photo; the capture fields that
are still empty (`method` photogrammetry, `device`, `software`, `captured_at`, `notes`); with `--photo-credit
TEXT` the photo credit if none is set. A field that already holds another value is reported, never
overwritten. Running it again changes nothing. `--replace-photo` (only with `--only <id>`) replaces the photo
in slot 0. Sign-in: `CSC_TOKEN`, else user name and password; the account
moderates the dataset or is an admin. `--only <id>` and `--limit N` for a trial.
