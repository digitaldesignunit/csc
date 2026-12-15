# Sheet scanning: calibration and contour detection

The steps run as `invoke` tasks in `src/py_modules/csc_sheetscan` (`invoke --list`, `invoke -h <task>`). The default
folders are defined at the top of `sheets.py`, relative to this folder; every task takes other paths as options.

| Folder or file | Holds |
|---|---|
| `inputdata/queue/chess/` | the chessboard photos for the calibration (`.jpg`) |
| `inputdata/queue/raw/` | the photos of the sheets, straight from the camera (`.jpg`) |
| `inputdata/datasets/` | the datasets made from the queue |
| `outputdata/undist/` | the undistorted images; written by the tasks, do not put files here |
| `outputdata/sheets/`, `outputdata/processed/` | the results and the archive of processed queues |
| `config/coefficients.yml`, `config/xform.yml` | the camera coefficients and the perspective transformation |

1. **Camera coefficients**, from the chessboard photos:

   ```
   invoke imgcalibration
   ```

2. **Undistorted images**, from the raw photos. Empty `outputdata/undist/` first:

   ```
   invoke imgundistortion
   ```

3. **Perspective of the working area.** Measure its width and height in millimetres. A window opens: click the four
   corners in any order, then press Enter. A wrong click cannot be undone; run the task again.

   ```
   invoke imgperspective --width 1131 --height 1131
   ```

4. **Contours of a queue of sheets:** `invoke processqueue`; `invoke reprocessdatasets` repeats the detection on stored
   datasets.
