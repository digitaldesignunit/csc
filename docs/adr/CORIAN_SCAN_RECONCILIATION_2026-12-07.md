# Corian scan reconciliation -- cscscan vs. CSC (2026-12-07)

Read-only check of the predecessor scanning repository `cscscan` against the mineral composite (Corian)
components in CSC. The check itself changed nothing in CSC or in `cscscan`; all numbers come from scripts run
over the files named below, and those scripts are not kept. The repairs it led to are listed under
"Follow-ups".

## Sources

- `cscscan` (local clone, last commit 2024-05): `src/cscscan/sheets` (current scanner), `src/cscscan/sheetscan`
  (older scanner), `src/cscscan/label` (QR label generator), `gh_dev/` (Grasshopper database interface).
- Scan images: `sheets/inputdata/queue/raw/<batch>/*.jpg` and the processed datasets
  `sheets/inputdata/datasets/<yymmdd-hhmmss>_SCANDATA/` (`_raw`, `_undist`, `_chess`, coefficients, xform).
- Scan results: `sheets/outputdata/sheets/<uuid>.json` (477 files) and `sheetscan/outputdata/sheets/<uuid>.json`
  (158 files, older format).
- Printed labels: `label/output/batch_a..d/*.jpg` (35 sheets, 3 x 7 labels each); `sheetscan/qrcodes/` is a copy
  of `batch_a` and `batch_b`. The QR codes were decoded with OpenCV for this check.
- CSC: local dump `mongodb_collections_local/261104` (identities and snapshots), cross-checked against
  production through the read-only CSC MCP on 2026-12-07. The totals agree: 527 components, 490 not in place,
  37 out of circulation.

## How the scanner worked

One panel per photo. A panel lies on a 1500 x 1500 mm working area under a fixed camera and carries a printed
QR label. Per dataset the scanner calibrates the lens with chessboard photos, undistorts every photo, warps it
to the working area, reads the QR code (a UUID) and takes the largest outer contour as the outline. The
outline is simplified (Ramer-Douglas-Peucker), aligned to its minimum bounding rectangle and written as one
JSON per panel: `_id` (the QR UUID), `material: corian`, `materialthickness: 12.0`, `geometry.polyline`,
`color` (mean RGB), `bbx.xy`, `iframe`. The file name is the UUID; the source photo is not recorded in the JSON.

## Scan batches

| Raw batch | Photos | Dataset(s) | Scanner run |
|---|---|---|---|
| `240305_DDU_Scan_Batch_00` (setup photos) | 6 | `240319-175318` | both scanners |
| `240308_DDU_Scan_Batch_01` | 33 | `240319-175640` | both scanners |
| `240308_DDU_Scan_Batch_02` | 119 | `240319-180037` | both scanners |
| `240316_DDU_Scan_Batch_03` | 34 | `240319-173947` | `sheets` |
| `240324_DDU_Scan_Batch_04` | 51 | `240401-134404` | `sheets` |
| `240416_DDU_Scan_Batch_05` | 188 | `240420-154747`, `240421-133149` (same photos twice) | `sheets` |
| `240422_DDU_Scan_Batch_06` | 10 | `240422-162456` | `sheets` |
| `240422_DDU_Scan_Batch_07` | 36 | `240422-162737` | `sheets` |
| Total | 477 | | |

The `sheets` JSONs were written in two runs: 431 on 2024-04-21 (batches 00 to 05) and 46 on 2024-04-22
(batches 06 and 07). The older `sheetscan` run (2024-03-12/13) covers batches 00 to 02 only (158 panels).
Photo numbers have gaps between batches (for example `240416_DDU_Scan_536` is absent); every photo that is
there has a result.

## What is in CSC

527 mineral composite components, all `IfcPlate`, planar, 12 mm thick, quantity 1, one snapshot each
(v0, published), all private (dataset members only).

| Dataset | Components | In circulation | Out of circulation |
|---|---|---|---|
| `mineral_composite_panels` ("Corian Panel 001" to "477") | 477 | 441 | 36 (split) |
| `ddu_aggregations` ("DDU_AGGREGATIONS_001" to "054") | 50 | 49 | 1 (split) |
| Total | 527 | 490 | 37 |

The panels were created in CSC on 2024-06-21. Their origin is an offcut at the fabricator named in the origin
record, dated 2022-10-26. The aggregation components were created in 2026-04/05 when panels were cut in the
DDU Aggregations Studio.

## Scan results vs. CSC panels

- **Ratio 1 : 1 : 1.** 477 scan photos, 477 sheet JSONs, 477 CSC panels. Every scanned UUID is a CSC
  component id, and every CSC panel is a scanned UUID. No duplicate UUIDs, no scan without a CSC component, no
  panel without a scan.
- **Geometry carried over unchanged.** The CSC primary prism profile is the scanned polyline without its
  closing duplicate point (vertex count = scan - 1 for all 477). The areas agree to floating point noise
  (< 2e-15 relative). Colour agrees for 477 of 477. Thickness is 12 mm on both sides.
- **Older scanner run.** The 158 `sheetscan` results have the same UUIDs and the same areas (ratio 1.000), but a
  coarser outline (mean 20.5 vs. 42.8 vertices) and no alignment to the bounding rectangle. CSC holds the
  `sheets` version.
- **Not carried over (at the time of the check).** No CSC panel has a photo (`photo_count` 0) or capture metadata (`capture` null). The
  477 raw and undistorted scan photos, the calibration files and the link photo -> component exist only in
  `cscscan`. The scan date per panel (2024-03 to 2024-04) is not recorded in CSC either; the snapshot date is
  the origin date 2022-10-26.

## Printed labels vs. scans

35 label sheets x 21 labels = 735 printed UUIDs; 732 decoded (3 cells unreadable in the image files).

| Label batch | Decoded | Scanned (= in CSC) | Printed, never scanned |
|---|---|---|---|
| `batch_a` | 103 | 0 | 103 |
| `batch_b` | 209 | 209 | 0 |
| `batch_c` | 210 | 188 | 22 |
| `batch_d` | 210 | 46 | 164 |
| Total | 732 | 443 | 289 |

- By count, `batch_b` went to 6 panels of batch 01, 118 of batch 02 and all 85 of batches 03 and 04;
  `batch_c` to batch 05 (188 of 188); `batch_d` to batches 06 and 07 (46 of 46).
- 34 scanned panels carry a UUID that is not on any kept label sheet: the 6 setup photos of batch 00, 27 of the
  33 panels of batch 01 and 1 of batch 02 (likely an unreadable `batch_b` cell). An earlier label print is not
  kept in the repository.
- **289 printed UUIDs never reached a scan, and none of them is in CSC.** If these labels were stuck on panels,
  up to 186 panels (22 of `batch_c`, 164 of `batch_d`) may sit in storage unscanned; `batch_a` looks unused as a
  whole. The repository cannot tell whether those labels were ever applied.

## Ratios

| Quantity | Value |
|---|---|
| Panel area, total | 79.67 m2 |
| Panel area, mean / median | 0.167 / 0.141 m2 |
| Panel area, min / max | 0.066 / 0.447 m2 |
| Panel bounding box, median longest x shortest side | 477 x 322 mm (aspect 1.62) |
| Panel longest side, distribution | 200-399 mm: 62; 400-599: 278; 600-799: 119; 800-999: 15; 1000-1199: 3 |
| Panel fill (area / bounding rectangle), mean | 0.94 |
| Panels in circulation | 441 of 477 (92.5 %), 72.05 m2 (90.4 % of panel area) |
| Panels split | 36 of 477 (7.5 %), 7.62 m2 (9.6 % of panel area) |
| Pieces cut from those 36 panels | 44 (29 panels gave 1 piece, 6 gave 2, 1 gave 3) |
| Area of the 44 pieces / area of their 36 panels | 3.85 / 7.62 m2 = 50.6 % |
| Same ratio per panel, median (min to max) | 51.7 % (18.3 % to 99.7 %) |
| Aggregation component area, total / in circulation | 4.54 / 4.43 m2 |
| Aggregation component area, mean / median | 0.091 / 0.087 m2 |
| Aggregation fill (area / bounding rectangle), mean | 0.68 |
| Aggregation components vs. panels, by count | 50 : 477 (about 1 : 9.5) |
| Aggregation components vs. panels, by area | 4.54 : 79.67 m2 (5.7 %) |

The cut pieces are smaller and much less rectangular than the panels (fill 0.68 vs. 0.94); about half the area
of a split panel reappears in the catalog.

## Gaps and inconsistencies in CSC

1. **Repairable parent link.** `DDU_AGGREGATIONS_047` has origin `unknown` with the note "Measured by Hand,
   Parent not found" and names the id `69da7c05ede1401685c08aa62c20bb8c`. That id is `Corian Panel 212`
   (`69da7c05-ede1-4016-85c0-8aa62c20bb8c`): scanned in `cscscan`, in CSC, still in circulation, 0.401 m2 against
   0.199 m2 for the piece. The lookup most likely failed on the hyphen-less form of the UUID. If the piece was
   cut from panel 212, the piece needs the parent link and panel 212 needs an exit by split.
2. **Four pieces without a parent.** `DDU_AGGREGATIONS_013`, `_022`, `_040`, `_054` have origin `offcut` (copied
   from the panels) but no parent. Their parents are either panels that are not marked as split, or panels that
   were never scanned (see the 289 unscanned labels).
3. **One nested split.** `DDU_AGGREGATIONS_003` was itself split into `DDU_AGGREGATIONS_018`; this is the only
   aggregation component out of circulation.
4. **Numbering gap.** Aggregation names `_050` to `_053` are not used; the series jumps from `_049` to `_054`.
5. **Name vs. catalog number.** Panel names and catalog numbers follow different orders (for example `Corian
   Panel 212` is catalog number 115). Not an error, but easy to confuse.
6. **Aggregation geometry.** The 50 aggregation components have an authored prism, no scan and no photo; their
   geometry did not come from `cscscan`.

## Follow-ups

Done in production on 2026-12-07, after a backup:

- Parent link of `DDU_AGGREGATIONS_047` --> `Corian Panel 212`: `scripts/db_maintenance/link_parent.py`. It sets
  the derived `parent_identities` in the database (the one write the API refuses), then lets the API re-inherit
  the parent's origin and derive the panel's `split` exit; the lost note goes to the piece's v0 capture
  (`method` manual, "Measured by hand.").
- Scan photos and capture details of the 477 panels: `scripts/import/corian_scans/` (`prepare.py` pairs each scan
  photo with its panel and saves a downscaled copy of the whole undistorted photo; `upload.py` puts it into
  photo slot 0 and fills the empty capture fields of v0 through the API).

Set aside for now:

- Check the storage for panels with `batch_c` / `batch_d` labels that were never scanned.
- Match the four parentless pieces against panels by outline.
- The earlier label print and the numbering gap of the aggregation components.
