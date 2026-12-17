# Grasshopper Development

## Copy-Paste Info for Grasshopper Development

### Python virtual environments (Rhino 8 and Rhino 9)

Rhino 8 runs the scripts on CPython 3.9, Rhino 9 on CPython 3.13, and one
header serves both (decision 8.213). The scripts run in two environments
(decision 8.95). The versions are in one place, `grasshopper_lib/envs.json`;
`invoke gh-headers` writes the `# venv:` and `# r:` header of every component
listed there, so do not type them by hand. One Rhino session runs one
interpreter, so `numpy` has the same value in both.

| environment | packages | components |
|---|---|---|
| `DDU_CSC` (the bridge) | `requests`, `numpy` | Session, Fetch*, Filter*, Disassemble, Create*, Add*, builders, ReinforcementLayout, AddEvidence, ... |
| `DDU_CSC_MATCH` (matchmaking, frames) | `numpy`, `scipy`, `scikit-learn`, `trimesh`, `networkx` | ApplyFrame, ComputeFrame, ComputePCA, ComputeTSNE, ComputePCAOrientation, AssignmentPoints, RadialSignature, VisualizeEmbedding |

What a header looks like (written for you):

```
# -*- coding: utf-8 -*-
#! python3
# venv: DDU_CSC
# r: requests==2.32.5
# r: numpy<2.3
print('ENV OK!')
```

A value in `envs.json` is an exact version, or starts with an operator and is
then written as it is. One limit for each package and no environment marker:
Rhino 8 leaves a broken environment at a comma, Rhino 9 drops a line with a
marker (`headers.py` refuses both). `numpy` (`<2.3`) and `scipy` (`<1.17`)
carry an upper limit: Rhino 8 gets numpy 2.0.2 and scipy 1.13.1, Rhino 9 a
newer release below the limit. The others are exact. `trimesh` stays at 4.12.2
because Rhino 8 is Python 3.9 (the server runs trimesh 5.1 on Python 3.13;
`bounds.py` is the same code). `tests/grasshopper/test_frame_parity.py` keeps
the frame of `ComputeFrame` / `ApplyFrame` equal to the server's.

### The shared library `csc_gh` (part C, decision 8.111)

The code the components share lives in the package `grasshopper_lib/csc_gh/`
(modules `ply`, `build`, `read`, `convention`, `frame`, `upload`, `texture`, `rhino`,
`doc`, `ports`, `messages`, `layout`, `signin`; `csc_gh.__version__`). It is installed to Rhino's
scripts folder, which Rhino puts on `sys.path` of every Python 3 script, so
a component does `import csc_gh` (and `from csc_gh.build import ...`) instead
of carrying a copy. Users get it with `CSC_Update`; **you** link the folder to
the repository once for each Rhino, so that an edit is live there. Rhino 8 and
Rhino 9 each have their own scripts folder:

```
cmd /c mklink /J "%APPDATA%\McNeel\Rhinoceros\8.0\scripts\csc_gh" "<repo>\grasshopper_lib\csc_gh"
cmd /c mklink /J "%APPDATA%\McNeel\Rhinoceros\9.0\scripts\csc_gh" "<repo>\grasshopper_lib\csc_gh"
```

(a directory junction needs no administrator rights; remove a copy of the
folder first). Rhino caches imported modules: after an edit either restart
Rhino or start it with the environment variable `CSC_DEV_RELOAD=1`; then every
solve of a CSC component reloads the `csc_gh` modules in dependency order
(`importlib.reload`) and re-binds the names the component took. The tests
import the package from the repository (`tests/grasshopper/conftest.py`).

A component takes its library with a version check and shows one message when
the library is missing or too old ("CSC library <x> too old or missing: run
CSC_Update, then restart Rhino"). The declared outputs (`OUTPUTS`) and the
runtime message levels are set by `csc_gh.ports` and `csc_gh.messages`; both
imports sit in a guard, so a component never stops because of them.

To add an output, add it to `OUTPUTS` and return one more value in every
`return` of `RunScript`; it appears with the next run. An output added on the
canvas stays too, but a component with several outputs then reports "Output
count mismatch" until `RunScript` returns a value for it, and the early returns
follow `OUTPUTS`. When `CSC_Update` replaces the source, it removes the outputs
the new one does not declare.

Keep the `Version: <number>` line of a component the first line that matches
"version" in the file (a test checks it: the updater reads the first one), and
raise it when the source changes. `invoke gh-headers` writes the environment
header of the components `envs.json` lists (`--check` only reports); every
bridge component lists `charset_normalizer`, unpinned: an environment without
it often does not resolve and hangs.

Tests outside Rhino: `pytest tests/grasshopper` (the pure parts, in the server
environment and in a Python 3.9 environment with the packages above). The Rhino
parts run in a headless Rhino 8 with `CSC_TEST_RHINO=1` and `rhinoinside`
(a scratch virtual environment of Python 3.9, never a user environment).

#### Tests inside Rhino 8 and Rhino 9

Run them once in Rhino 8 and once in Rhino 9 for every `--gh` release
(decision 8.213). In each Rhino, enter on the command line (the path of your
repository without spaces, else in quotes):

```
_-ScriptEditor _Run <repo>\tests\grasshopper\run_in_rhino.py
```

or open the file with `_ScriptEditor` and run it there. The script runs the
three Rhino-bound test files in the Rhino that opened it, in an environment of
its own (`CSC_RHINO_TESTS`; the first run installs it, which takes several
minutes). It writes the versions, the numbers of passed, failed and skipped
tests and PASSED or FAILED to `.dev/logs/rhino-tests-rhino8.log` or
`rhino-tests-rhino9.log`. It fails when a test fails, and when fewer tests ran
than were collected. If it does not find the repository, set the environment
variable `CSC_REPO` to its folder before Rhino starts.

### Author & Version

```
"""
Author: <Your Name>
License: MIT License
Version: 250820
"""
```

### Component Params (Python)
```
# GHENV COMPONENT SETTINGS
ghenv.Component.Name = 'Session'
ghenv.Component.NickName = 'CSC_Session'
ghenv.Component.Category = 'DDU_CSC'
ghenv.Component.SubCategory = '1 User'
ghenv.Component.Description = (
    'Component Description'
)
```

### Component SubCategories (Python)

```
ghenv.Component.SubCategory = '0 Development'
ghenv.Component.SubCategory = '1 User'
ghenv.Component.SubCategory = '2 Catalog Interface'
ghenv.Component.SubCategory = '3 Component Operations'
ghenv.Component.SubCategory = '4 RhinoDoc Interaction'
ghenv.Component.SubCategory = '5 Matchmaking Tools'
ghenv.Component.SubCategory = '6 Data Tools'
ghenv.Component.SubCategory = '7 Geometry Tools'
ghenv.Component.SubCategory = '8 Visualization'
ghenv.Component.SubCategory = '9 D2P Components Interface'
```


### Component Params (C#)
```
// GHENV COMPONENT SETTINGS
this.Component.Name = "FindLargestFlatSide";
this.Component.NickName = "FindLargestFlatSide";
this.Component.Category = "DDU_CSC";
this.Component.SubCategory = "7 Geometry Tools";
this.Component.Description = (
    "Finds the largest flat side of a mesh using optimized algorithm. " +
    "Uses normal clustering and early termination heuristics for performance.");
```