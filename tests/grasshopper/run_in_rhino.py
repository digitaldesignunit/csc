#! python 3
# venv: CSC_RHINO_TESTS
# r: charset_normalizer
# r: requests==2.32.5
# r: numpy<2.3
# r: scipy<1.17
# r: scikit-learn==1.6.1
# r: trimesh==4.12.2
# r: networkx==3.2.1
# r: d2p-core-py==0.1.2
# r: pytest==8.4.2
"""Run the Rhino-bound tests inside the Rhino that opens this file (decision
8.213): once in Rhino 8 and once in Rhino 9 for every ``--gh`` release. How to
start it: ``grasshopper_development/README.md``.

The environment ``CSC_RHINO_TESTS`` is its own, so ``DDU_CSC`` and
``DDU_CSC_MATCH`` stay as they are. Its packages have the values of
``grasshopper_lib/envs.json`` (``test_headers.py`` compares them). The result
goes to ``.dev/logs/rhino-tests-rhino<major>.log``: the versions, the numbers
of passed, failed and skipped tests, and PASSED or FAILED in the last line. A
run fails when a test fails and when fewer tests ran than were collected.

Python 3.9 compatible (Rhino 8).
"""

import io
import os
import sys
import time
import traceback
import types
from importlib import metadata

import Rhino

TEST_FILES = ('tests/grasshopper/test_rhino_headless.py',
              'tests/grasshopper/test_rhino_components.py',
              'tests/grasshopper/test_rhino_doc.py')
PACKAGES = ('charset_normalizer', 'requests', 'numpy', 'scipy',
            'scikit-learn', 'trimesh', 'networkx', 'd2p-core-py', 'pytest')


def find_repository():
    """The folder that holds ``grasshopper_lib``: ``CSC_REPO`` when set, else
    the one above this file, else the one above the working folder."""
    starts = [os.environ.get('CSC_REPO')]
    here = globals().get('__file__')
    starts.append(os.path.dirname(os.path.abspath(here)) if here else None)
    starts.append(os.getcwd())
    for start in starts:
        folder = os.path.abspath(start) if start else None
        while folder:
            if os.path.isfile(os.path.join(folder, 'grasshopper_lib',
                                           'envs.json')):
                return folder
            parent = os.path.dirname(folder)
            folder = None if parent == folder else parent
    raise RuntimeError(
        'The repository was not found. Set the environment variable CSC_REPO '
        'to its folder before Rhino starts, or run this file from inside the '
        'repository.')


def forget(repository):
    """Drop the modules of the tests and of ``csc_gh``: Rhino keeps imported
    modules, so a second run would test the old code."""
    roots = tuple(os.path.normcase(os.path.join(repository, name)) + os.sep
                  for name in ('tests', 'grasshopper_lib'))
    for name, module in list(sys.modules.items()):
        path = getattr(module, '__file__', None)
        if name == '__main__':
            continue
        if name.split('.')[0] == 'csc_gh' or (
                path and os.path.normcase(os.path.abspath(path))
                .startswith(roots)):
            del sys.modules[name]


class Tally:
    """A pytest plugin that counts what was collected and what ran."""

    def __init__(self):
        self.collected = 0
        self.outcomes = {}
        self.problems = []

    def pytest_collectreport(self, report):
        if report.outcome != 'passed':
            self.problems.append('%s: %s at collection'
                                 % (report.nodeid, report.outcome))

    def pytest_deselected(self, items):
        self.problems.append('%d tests deselected' % len(items))

    def pytest_collection_finish(self, session):
        self.collected = len(session.items)

    def pytest_runtest_logreport(self, report):
        if report.failed:
            self.outcomes[report.nodeid] = 'failed'
            text = report.longreprtext.strip().splitlines()
            self.problems.append('%s failed in %s: %s' % (
                report.nodeid, report.when, text[-1][:300] if text else ''))
        elif report.skipped:
            self.outcomes[report.nodeid] = 'skipped'
            self.problems.append('%s skipped' % report.nodeid)
        elif report.when == 'call':
            self.outcomes.setdefault(report.nodeid, 'passed')

    def count(self, outcome):
        return list(self.outcomes.values()).count(outcome)


def run_tests(repository, tally):
    """pytest on the three Rhino-bound files; returns its exit code and its
    output. ``rhinoinside`` is a stand-in here: Rhino runs already."""
    saved_folder, saved_path = os.getcwd(), list(sys.path)
    saved_switch = os.environ.get('CSC_TEST_RHINO')
    saved_stub = sys.modules.get('rhinoinside')
    saved_bytecode = sys.dont_write_bytecode
    saved_streams = sys.stdout, sys.stderr
    output = io.StringIO()
    try:
        forget(repository)
        os.environ['CSC_TEST_RHINO'] = '1'
        stub = types.ModuleType('rhinoinside')
        stub.load = lambda *args, **kwargs: None
        sys.modules['rhinoinside'] = stub
        sys.dont_write_bytecode = True
        os.chdir(repository)
        # before an installed or linked copy in the Rhino scripts folder
        sys.path.insert(0, os.path.join(repository, 'grasshopper_lib'))
        sys.stdout = sys.stderr = output
        import pytest
        code = pytest.main(
            list(TEST_FILES) + ['-m', '', '-q', '--no-header',
                                '-p', 'no:cacheprovider',
                                '-p', 'no:faulthandler', '-rs', '--tb=short'],
            plugins=[tally])
        return int(code), output.getvalue()
    finally:
        sys.stdout, sys.stderr = saved_streams
        forget(repository)
        os.chdir(saved_folder)
        sys.path[:] = saved_path
        sys.dont_write_bytecode = saved_bytecode
        if saved_switch is None:
            os.environ.pop('CSC_TEST_RHINO', None)
        else:
            os.environ['CSC_TEST_RHINO'] = saved_switch
        if saved_stub is None:
            sys.modules.pop('rhinoinside', None)
        else:
            sys.modules['rhinoinside'] = saved_stub


def run():
    started = time.time()
    repository = find_repository()
    lines = ['Rhino %s' % Rhino.RhinoApp.Version,
             'Python %s' % sys.version.split()[0]]
    for name in PACKAGES:
        try:
            lines.append('%s %s' % (name, metadata.version(name)))
        except metadata.PackageNotFoundError:
            lines.append('%s MISSING' % name)
    tally = Tally()
    code, output = None, ''
    try:
        code, output = run_tests(repository, tally)
    except Exception:
        tally.problems.append(traceback.format_exc())
    ran = tally.count('passed') + tally.count('failed')
    good = (code == 0 and tally.collected > 0 and ran == tally.collected
            and not tally.problems)
    summary = ('collected %d, passed %d, failed %d, skipped %d, %.0f s'
               % (tally.collected, tally.count('passed'),
                  tally.count('failed'), tally.count('skipped'),
                  time.time() - started))
    verdict = 'PASSED' if good else 'FAILED'
    lines += [summary] + tally.problems + [verdict]

    folder = os.path.join(repository, '.dev', 'logs')
    os.makedirs(folder, exist_ok=True)
    log = os.path.join(folder, 'rhino-tests-rhino%d.log'
                       % Rhino.RhinoApp.Version.Major)
    with open(log, 'w', encoding='utf-8', newline='\n') as handle:
        handle.write('\n'.join(lines) + '\n\n' + output)
    print('%s: %s\n%s' % (verdict, summary, log))
    if not good:
        raise RuntimeError('The Rhino tests FAILED, see %s' % log)


run()
