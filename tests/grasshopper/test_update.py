"""The updater installs the shared library next to the UserObjects (decision
8.111): HTTPS, every file checked against the manifest, an atomic rename, the
old package kept until the new one is in place, a development link never
replaced."""

from __future__ import annotations

import hashlib
import os
import re
import subprocess
import sys
import types
from pathlib import Path

import pytest

import compstub

REPO = Path(__file__).resolve().parents[2]
PACKAGE = REPO / 'grasshopper_lib' / 'csc_gh'


@pytest.fixture(scope='module')
def up():
    return compstub.load_component('Update').ns


def manifest_of(files, version='261099'):
    return {'version': version, 'files': [
        {'path': name, 'size': len(data),
         'sha256': hashlib.sha256(data).hexdigest()}
        for name, data in sorted(files.items())]}


FILES = {'__init__.py': b"__version__ = '261099'\n", 'build.py': b'X = 1\n'}


def test_the_update_component_sets_no_message_text_itself():
    text = (compstub.SRC / 'DDU_CSC_Update.py').read_text(encoding='utf-8')
    assert 'Component.Message' not in text


# THE MANIFEST ------------------------------------------------------------------
def test_a_manifest_needs_a_version_files_and_checksums(up):
    check = up['check_manifest']
    assert check(manifest_of(FILES))
    for bad in (None, {}, {'version': '1'}, {'version': '1', 'files': []},
                {'version': '1', 'files': [{'path': '../x.py',
                                            'sha256': '0' * 64}]},
                {'version': '1', 'files': [{'path': 'a/b.py',
                                            'sha256': '0' * 64}]},
                {'version': '1', 'files': [{'path': 'build.py',
                                            'sha256': 'zz'}]},
                {'version': '1', 'files': [{'path': 'build.py',
                                            'sha256': '0' * 64}]}):
        with pytest.raises(up['LibraryInstallError']):
            check(bad)


def test_versions_and_servers(up):
    key = up['library_version_key']
    assert key('261005') < key('261005a') < key('261006')
    assert key(None) < key('000001')
    secure = up['secure_server']
    assert secure('https://csc.example.org')
    assert secure('http://localhost:8000') and secure('http://127.0.0.1:8')
    assert secure('http://[::1]:8000')
    assert not secure('http://csc.example.org')
    assert not secure('ftp://localhost') and not secure('')


# THE SCRIPTS FOLDER OF THE RUNNING RHINO (decision 8.213) --------------------
def in_rhino(up, monkeypatch, major):
    version = types.SimpleNamespace(Major=major)
    monkeypatch.setitem(up, 'Rhino', types.SimpleNamespace(
        RhinoApp=types.SimpleNamespace(Version=version)))


def scripts_of(root, version):
    return os.path.join(root, 'McNeel', 'Rhinoceros', version, 'scripts')


@pytest.mark.parametrize('major, version', [(8, '8.0'), (9, '9.0')])
def test_the_scripts_folder_is_the_one_on_sys_path(up, monkeypatch, major,
                                                   version):
    in_rhino(up, monkeypatch, major)
    folder = scripts_of('x', version)
    monkeypatch.setattr(sys, 'path', ['/a', folder, '/b'])
    assert up['scripts_folder']() == os.path.normpath(folder)


@pytest.mark.parametrize('major, version', [(8, '8.0'), (9, '9.0')])
@pytest.mark.parametrize('order', [('8.0', '9.0'), ('9.0', '8.0')])
def test_the_scripts_folder_of_the_other_rhino_is_passed_over(
        up, monkeypatch, major, version, order):
    in_rhino(up, monkeypatch, major)
    monkeypatch.setattr(sys, 'path', [scripts_of('x', v) for v in order])
    assert up['scripts_folder']() == os.path.normpath(
        scripts_of('x', version))


@pytest.mark.parametrize('major, version', [(8, '8.0'), (9, '9.0')])
@pytest.mark.parametrize('platform', ['win32', 'darwin'])
def test_the_scripts_folder_falls_back_to_the_running_version(
        up, monkeypatch, major, version, platform):
    in_rhino(up, monkeypatch, major)
    monkeypatch.setattr(sys, 'path', ['/a', scripts_of('x', '7.0')])
    monkeypatch.setattr(sys, 'platform', platform)
    parts = os.path.normpath(up['scripts_folder']()).split(os.sep)
    assert parts[-4:] == ['McNeel', 'Rhinoceros', version, 'scripts']
    assert ('Application Support' in parts) == (platform == 'darwin')


# THE INSTALL --------------------------------------------------------------------
def reader(files):
    return files.get


def test_a_first_install_writes_the_package(up, tmp_path):
    version = up['install_library'](str(tmp_path), manifest_of(FILES),
                                    reader(FILES))
    assert version == '261099'
    assert sorted(os.listdir(tmp_path)) == ['csc_gh']
    assert (tmp_path / 'csc_gh' / 'build.py').read_bytes() == b'X = 1\n'
    assert up['library_version_of'](str(tmp_path / 'csc_gh')) == '261099'


def test_an_update_replaces_the_old_package_and_leaves_no_backup(up, tmp_path):
    old = tmp_path / 'csc_gh'
    old.mkdir()
    (old / '__init__.py').write_text("__version__ = '261001'\n")
    (old / 'stale.py').write_text('gone = True\n')
    up['install_library'](str(tmp_path), manifest_of(FILES), reader(FILES))
    assert sorted(os.listdir(tmp_path)) == ['csc_gh']
    assert sorted(os.listdir(old)) == ['__init__.py', 'build.py']


def test_a_wrong_checksum_installs_nothing_and_keeps_the_old_package(
        up, tmp_path):
    old = tmp_path / 'csc_gh'
    old.mkdir()
    (old / '__init__.py').write_text("__version__ = '261001'\n")
    tampered = dict(FILES, **{'build.py': b'X = 2\n'})
    with pytest.raises(up['LibraryInstallError']) as info:
        up['install_library'](str(tmp_path), manifest_of(FILES),
                              reader(tampered))
    assert 'checksum' in str(info.value)
    assert up['library_version_of'](str(old)) == '261001'
    assert sorted(os.listdir(tmp_path)) == ['csc_gh']      # no temp folder


def test_a_missing_file_or_a_wrong_version_installs_nothing(up, tmp_path):
    with pytest.raises(up['LibraryInstallError']):
        up['install_library'](str(tmp_path), manifest_of(FILES),
                              reader({'__init__.py': FILES['__init__.py']}))
    with pytest.raises(up['LibraryInstallError']) as info:
        up['install_library'](str(tmp_path),
                              manifest_of(FILES, version='261100'),
                              reader(FILES))
    assert 'version' in str(info.value)
    assert os.listdir(tmp_path) == []


def test_a_failing_rename_puts_the_old_package_back(up, tmp_path,
                                                    monkeypatch):
    old = tmp_path / 'csc_gh'
    old.mkdir()
    (old / '__init__.py').write_text("__version__ = '261001'\n")
    real = os.rename
    calls = []

    def rename(source, target):
        calls.append((source, target))
        if os.path.basename(str(source)).startswith('.csc_gh_new_'):
            raise OSError('locked')                 # the new folder
        return real(source, target)

    monkeypatch.setattr(os, 'rename', rename)
    with pytest.raises(up['LibraryInstallError']):
        up['install_library'](str(tmp_path), manifest_of(FILES),
                              reader(FILES))
    monkeypatch.undo()
    assert up['library_version_of'](str(old)) == '261001'
    assert sorted(os.listdir(tmp_path)) == ['csc_gh']


def test_a_link_to_a_repository_is_never_replaced(tmp_path):
    module = compstub.load_component('Update').ns
    module['is_link'] = lambda path: True           # the module's own name
    with pytest.raises(module['LibraryInstallError']) as info:
        module['install_library'](str(tmp_path), manifest_of(FILES),
                                  reader(FILES))
    assert 'link' in str(info.value)
    assert os.listdir(tmp_path) == []


def test_is_link_is_false_for_a_folder_and_a_missing_path(up, tmp_path):
    assert up['is_link'](str(tmp_path)) is False
    assert up['is_link'](str(tmp_path / 'nothing')) is False


# THE LOCAL CHECKOUT -------------------------------------------------------------
def test_the_package_of_this_checkout_installs_and_imports(up, tmp_path):
    manifest, read = up['local_library_manifest'](str(REPO))
    import csc_gh
    assert manifest['version'] == csc_gh.__version__
    names = {f['path'] for f in manifest['files']}
    assert names == {p.name for p in PACKAGE.glob('*.py')}
    up['install_library'](str(tmp_path), manifest, read)
    code = ('import csc_gh; print(csc_gh.__version__); '
            'import csc_gh.build, csc_gh.ports, csc_gh.messages')
    out = subprocess.run(
        [sys.executable, '-c', code], capture_output=True, text=True,
        env={**os.environ, 'PYTHONPATH': str(tmp_path)})
    assert out.returncode == 0, out.stderr
    assert out.stdout.strip() == csc_gh.__version__




# THE USER OBJECTS (decision 8.155) -----------------------------------------------
def uo_entry(name, data):
    return {'name': name, 'size': len(data), 'sha256': hashlib.sha256(data).hexdigest()}


def uo_manifest(files):
    return {'ref': 'v1', 'version': '1', 'files': [uo_entry(n, d) for n, d in sorted(files.items())]}


UOS = {'DDU_CSC_A': b'ghuser a', 'DDU_CSC_B': b'ghuser b', 'DDU_CSC_C': b'ghuser c'}


def test_a_userobject_manifest_needs_files_names_and_checksums(up):
    check = up['check_userobject_manifest']
    assert check(uo_manifest(UOS))
    entry = uo_entry('DDU_CSC_A', b'x')
    for bad in (None, {}, {'files': []}, {'files': [{**entry, 'name': '../x'}]},
                {'files': [{**entry, 'name': 'a/b'}]}, {'files': [{**entry, 'name': ''}]},
                {'files': [{**entry, 'sha256': 'zz'}]}, {'files': [entry, entry]}):
        with pytest.raises(up['UserObjectError']):
            check(bad)


def test_an_installed_file_with_the_hash_of_the_manifest_is_skipped(up, tmp_path):
    installed = {}
    for name in ('DDU_CSC_A', 'DDU_CSC_B'):
        path = tmp_path / (name + '.ghuser')
        path.write_bytes(UOS[name])
        installed[name] = str(path)
    unchanged, to_fetch = up['plan_userobjects'](uo_manifest(UOS), installed)
    assert unchanged == ['DDU_CSC_A', 'DDU_CSC_B']
    assert [e['name'] for e in to_fetch] == ['DDU_CSC_C']          # missing: downloaded


def test_a_changed_file_is_downloaded_and_an_unreadable_one_too(up, tmp_path):
    changed = tmp_path / 'DDU_CSC_A.ghuser'
    changed.write_bytes(b'an old version')
    unchanged, to_fetch = up['plan_userobjects'](
        uo_manifest({'DDU_CSC_A': UOS['DDU_CSC_A']}),
        {'DDU_CSC_A': str(changed)})
    assert unchanged == [] and [e['name'] for e in to_fetch] == ['DDU_CSC_A']
    gone = up['plan_userobjects'](uo_manifest({'DDU_CSC_A': b'x'}),
                                  {'DDU_CSC_A': str(tmp_path / 'nothing.ghuser')})
    assert [e['name'] for e in gone[1]] == ['DDU_CSC_A']


def test_what_may_not_be_written(up):
    entry = uo_entry('DDU_CSC_A', b'right')
    problem = up['userobject_problem']
    assert problem(entry, b'right') is None
    assert problem(entry, None) == 'download failed'
    assert problem(entry, b'wrong, longer') == 'size mismatch'
    assert problem(entry, b'RIGHT') == 'checksum mismatch'         # same size, other bytes


def test_a_mismatch_keeps_the_old_file_and_the_others_are_written(up, tmp_path):
    old = tmp_path / 'DDU_CSC_B.ghuser'
    old.write_bytes(b'old b')
    entries = [uo_entry(n, d) for n, d in sorted(UOS.items())]
    served = dict(UOS, DDU_CSC_B=b'ghuser X')                      # same size, other bytes
    installed, failed = up['install_userobjects'](
        entries, lambda name: str(tmp_path / (name + '.ghuser')), served.get)
    assert installed == ['DDU_CSC_A', 'DDU_CSC_C']
    assert failed == [('DDU_CSC_B', 'checksum mismatch')]
    assert old.read_bytes() == b'old b'                            # the old file stays
    assert (tmp_path / 'DDU_CSC_A.ghuser').read_bytes() == UOS['DDU_CSC_A']
    assert sorted(os.listdir(tmp_path)) == ['DDU_CSC_A.ghuser', 'DDU_CSC_B.ghuser',
                                            'DDU_CSC_C.ghuser']    # no temporary file


def test_a_failure_does_not_stop_the_run(up, tmp_path):
    entries = [uo_entry(n, d) for n, d in sorted(UOS.items())]

    def read(name):
        if name == 'DDU_CSC_A':
            raise ConnectionError('the connection dropped')
        if name == 'DDU_CSC_B':
            return None                                            # an error answer
        return UOS[name]

    installed, failed = up['install_userobjects'](
        entries, lambda name: str(tmp_path / (name + '.ghuser')), read)
    assert installed == ['DDU_CSC_C']
    assert [n for n, _ in failed] == ['DDU_CSC_A', 'DDU_CSC_B']
    assert 'connection dropped' in failed[0][1] and failed[1][1] == 'download failed'
    assert not (tmp_path / 'DDU_CSC_A.ghuser').exists()


def test_a_write_that_fails_is_a_failed_file_not_a_stop(up, tmp_path):
    entries = [uo_entry(n, d) for n, d in sorted(UOS.items())]
    written = []

    def write(path, data):
        if path.endswith('DDU_CSC_A.ghuser'):
            raise PermissionError('read-only folder')
        written.append(os.path.basename(path))

    installed, failed = up['install_userobjects'](
        entries, lambda name: str(tmp_path / (name + '.ghuser')), UOS.get, write=write)
    assert written == ['DDU_CSC_B.ghuser', 'DDU_CSC_C.ghuser']
    assert installed == ['DDU_CSC_B', 'DDU_CSC_C']
    assert failed[0][0] == 'DDU_CSC_A' and 'read-only folder' in failed[0][1]


def test_a_write_in_one_step_leaves_no_temporary_file_when_it_fails(up, tmp_path, monkeypatch):
    target = tmp_path / 'DDU_CSC_A.ghuser'
    target.write_bytes(b'old')

    def broken(source, destination):
        raise OSError('rename failed')

    monkeypatch.setattr(os, 'replace', broken)
    with pytest.raises(OSError):
        up['write_userobject'](str(target), b'new')
    assert target.read_bytes() == b'old' and os.listdir(tmp_path) == ['DDU_CSC_A.ghuser']


def test_the_state_and_the_texts_after_a_failure(up):
    state = up['update_state']
    assert state([], False, False) == 'Updated'
    assert state([], False, True) == 'Restart Rhino'
    assert state([('A', 'x')], False, True) == 'Update incomplete, run again'
    assert state([], True, False) == 'Update incomplete, run again'
    assert up['STATE_INCOMPLETE'] == 'Update incomplete, run again'
    assert up['userobject_counts_text'](50, 4, 1) == 'UserObjects: 50 installed, 4 unchanged, 1 failed.'
    text = up['failed_userobjects_text']([('DDU_CSC_B', 'checksum mismatch'), ('DDU_CSC_A', 'download failed')])
    assert 'DDU_CSC_B (checksum mismatch), DDU_CSC_A (download failed)' in text


def test_the_local_checkout_has_the_same_manifest(up):
    manifest = up['local_userobject_manifest'](str(REPO))
    folder = REPO / 'grasshopper_userobjects'
    assert {f['name'] for f in manifest['files']} == {p.stem for p in folder.glob('*.ghuser')}
    for entry in manifest['files']:
        data = (folder / (entry['name'] + '.ghuser')).read_bytes()
        assert entry['size'] == len(data) and entry['sha256'] == hashlib.sha256(data).hexdigest()
    up['check_userobject_manifest'](manifest)


def test_the_file_hash_of_a_missing_file_is_none(up, tmp_path):
    assert up['file_sha256'](str(tmp_path / 'nothing')) is None
    path = tmp_path / 'f'
    path.write_bytes(b'abc')
    assert up['file_sha256'](str(path)) == hashlib.sha256(b'abc').hexdigest()


# A NEW SOURCE FOR A COMPONENT ON THE CANVAS (decision 8.155) ----------------------
class Text:
    def __init__(self, script):
        self.script = script

    def __str__(self):
        return self.script.compiled

    def Set(self, text):
        self.script.calls.append('text')
        self.script.compiled = text


class Script:
    """A script component on the canvas. Rhino makes the code from the source
    in ``SetParametersFromScript`` and may fit the RunScript line to the old
    inputs (``rewrites``)."""

    class RuntimeMessageLevel:
        Error = 'error'
        Warning = 'warning'

    Category = 'DDU_CSC'

    def __init__(self, guid, outputs=('out', 'A', 'B'), rewrites=False, inputs=()):
        self.InstanceGuid, self.rewrites = guid, rewrites
        self.NickName = 'nick-' + guid
        self.source = self.compiled = None
        self.calls, self.messages = [], []
        self.Params = types.SimpleNamespace(
            Input=[types.SimpleNamespace(Name=n, VolatileData=types.SimpleNamespace(
                AllData=lambda skip, v=v: v)) for n, v in inputs],
            Output=[types.SimpleNamespace(Name=n) for n in outputs],
            UnregisterOutputParameter=lambda p: self.Params.Output.remove(p),
            OnParametersChanged=lambda: self.calls.append('changed'))

    def SetSource(self, source):
        self.calls.append('source')
        self.source, self.compiled = source, None

    def SetParametersFromScript(self):
        self.calls.append('parameters')
        if self.compiled is None:
            self.compiled = self.source + ' (fitted)' if self.rewrites else self.source

    def VariableParameterMaintenance(self):
        self.calls.append('maintenance')

    def ExpireSolution(self, recompute):
        self.calls.append(('expire', recompute))

    def AddRuntimeMessage(self, level, message):
        self.messages.append((level, message))

    def names(self):
        return [p.Name for p in self.Params.Output]


class Document:
    def __init__(self, *objects):
        self.scheduled, self.Objects = [], list(objects)

    def ScheduleSolution(self, milliseconds, callback):
        self.scheduled.append(callback)


SOURCE = "OUTPUTS = [('A', 'A', 'x'), ('B', 'B', 'y')]\n"


@pytest.fixture
def updater():
    """``(module, the updater's component object, its own canvas component)``;
    the code object is the stand-in above, not Rhino's."""
    module = compstub.load_component('Update')
    module.ns['script_code'] = lambda c: (
        None if c.compiled is None else types.SimpleNamespace(Text=Text(c)))
    obj = compstub.instance(module, 'Update')
    obj.Component = Script('own')
    return module, obj, obj.Component


def test_a_new_source_gets_its_code_and_its_inputs(updater):
    script = Script('a')
    updater[0].ns['swap_source'](script, SOURCE)
    assert script.compiled == SOURCE
    assert script.calls == ['source', 'parameters', 'maintenance', 'changed']


def test_a_runscript_line_fitted_to_the_old_inputs_is_set_again(updater):
    script = Script('a', rewrites=True)
    updater[0].ns['swap_source'](script, SOURCE)
    assert script.compiled == SOURCE
    assert script.calls == ['source', 'parameters', 'text', 'parameters', 'maintenance', 'changed']


def test_the_sources_are_replaced_after_the_run_and_the_updater_last(updater):
    _, obj, own = updater
    document, one, two = Document(), Script('a'), Script('b')
    obj.schedule_replacements(document, [('U', own, 'u'), ('One', one, 'x'), ('Two', two, 'y')], 'DDU_CSC')
    assert len(document.scheduled) == 1
    assert own.calls == one.calls == two.calls == []       # nothing inside the solution
    order = []
    for script in (own, one, two):
        real = script.SetSource
        script.SetSource = lambda s, real=real, g=script.InstanceGuid: (order.append(g), real(s))
    document.scheduled[0](document)
    assert order == ['a', 'b', 'own']
    assert (one.compiled, two.compiled, own.compiled) == ('x', 'y', 'u')
    assert one.calls[-1] == two.calls[-1] == ('expire', False)
    assert ('expire', False) not in own.calls              # its messages stay


def test_a_failed_replacement_is_reported_and_the_others_go_on(updater):
    _, obj, own = updater
    document, bad, good = Document(), Script('a'), Script('b')
    bad.SetParametersFromScript = lambda: None             # Rhino makes no code
    obj.schedule_replacements(document, [('Bad', bad, 'x'), ('Good', good, 'y')], 'DDU_CSC')
    states = []
    obj._state = states.append
    document.scheduled[0](document)
    assert states == ['Update incomplete, run again']
    assert good.compiled == 'y' and ('expire', False) not in bad.calls
    (level, text), = own.messages
    assert level == 'error' and 'source of Bad: Rhino made no code' in text


@pytest.mark.parametrize('switch', ['Run', 'Bake'])
def test_nothing_runs_while_a_component_that_writes_is_switched_on(updater, switch):
    _, obj, own = updater
    writer = Script('w', inputs=[('Evidence', ['True']), (switch, ['True'])])     # not replaced
    one = Script('a')
    document = Document(types.SimpleNamespace(Category='Params'), writer, one, own)
    obj.schedule_replacements(document, [('One', one, 'x')], 'DDU_CSC')
    document.scheduled[0](document)
    assert one.compiled == 'x' and ('expire', False) not in one.calls
    (level, text), = own.messages
    assert level == 'warning' and 'nick-w' in text and 'press F5' in text


def test_only_a_switch_that_is_on_holds_the_components_back(up):
    on = up['switched_on']
    off = Script('a', inputs=[('Run', ['False']), ('Evidence', ['True'])])
    empty = Script('b', inputs=[('Run', [])])
    other = Script('c', inputs=[('Run', ['True'])])
    other.Category = 'Other'
    assert on(Document(off, empty, other), 'DDU_CSC') == []
    assert on(Document(off, Script('d', inputs=[('Run', ['False', 'True'])])), 'DDU_CSC') == ['nick-d']


@pytest.mark.parametrize('present, declared, removed', [
    (['A', 'B'], ['A', 'B'], []),
    (['A'], ['A', 'B'], []),                       # the component adds the missing one
    (['A', 'B', 'mine'], ['A', 'B'], [2]),
    (['A', 'gone', 'B'], ['A', 'B'], [1]),         # B keeps its wires
    (['old', 'B'], ['new', 'B'], []),              # a rename keeps its place
    (['old', 'B', 'mine'], ['new', 'B'], [2]),
    (['A', 'B', 'B'], ['A', 'B'], [2]),
    (['A', 'mine', 'B'], ['A', 'B', 'C'], [1]),    # although the count is right
    (['A', 'gone', 'B'], ['A', 'B', 'C'], [1]),
    (['A'], [], [0])])
def test_surplus_outputs(up, present, declared, removed):
    assert up['surplus_outputs'](present, declared) == removed


def test_a_new_source_removes_the_outputs_it_does_not_declare(updater):
    swap = updater[0].ns['swap_source']
    script = Script('a', outputs=('out', 'A', 'gone', 'B', 'mine'))
    swap(script, SOURCE)
    assert script.names() == ['out', 'A', 'B']
    script = Script('a', outputs=('A', 'B', 'mine'))       # without Rhino's own output
    swap(script, SOURCE)
    assert script.names() == ['A', 'B']
    script = Script('a', outputs=('out', 'A', 'B', 'mine'))
    swap(script, 'x = 1')                                  # declares none: left alone
    assert script.names() == ['out', 'A', 'B', 'mine']


def test_the_updater_reads_the_outputs_of_every_component(up):
    read = up['declared_outputs']
    without = set()
    for path in sorted(compstub.SRC.glob('DDU_CSC_*.py')):
        source = path.read_text(encoding='utf-8-sig')
        found = read(source)
        if found is None:
            without.add(path.stem[len('DDU_CSC_'):])
        else:
            block = source[source.index('\nOUTPUTS = ['):]
            block = block[:block.index('\n]')]
            assert found == re.findall(r"^    \('(\w+)',", block, re.MULTILINE), path.name
    assert without == {'Update', 'ExportScriptsAndSource', 'CreateReleaseFiles',
                       'CreatePublicDevelopmentFile'}
    assert read('print "python 2"') is None and read('OUTPUTS = make()') is None


def test_the_old_components_are_not_replaceable(up):
    assert set(up['REPLACEABLE_TYPES']) == {'PY3', 'IPY2', 'CS9'}


def test_the_end_of_run_line(up):
    assert up['replaced_summary'](['Alpha', 'Beta']) == (
        'New source for 2 components: Alpha, Beta. They get it when this run is over.')


# THE INSTALL RUN ------------------------------------------------------------------
@pytest.fixture
def install(updater, tmp_path):
    """Run ``RunScript`` against a small checkout, both toggles on; the
    canvas is the list of script components it is given."""
    module, obj, own = updater
    for name in ('grasshopper_userobjects_src', 'grasshopper_userobjects', 'installed'):
        (tmp_path / name).mkdir()
    source = tmp_path / 'grasshopper_userobjects_src'
    (source / 'DDU_CSC_One.py').write_text('# Version: 261217\nnew one\n')
    (source / 'DDU_CSC_Two.py').write_text('# Version: 261201\nnew two\n')
    (tmp_path / 'grasshopper_userobjects' / 'DDU_CSC_One.ghuser').write_bytes(b'uo')
    document = Document()
    own.OnPingDocument = lambda: document
    obj.Component = own
    obj.AddRuntimeMessage = own.AddRuntimeMessage
    own.RuntimeMessageLevel = types.SimpleNamespace(Error='error', Warning='warning', Remark='remark')
    obj.get_userobjects_dir = lambda: str(tmp_path / 'installed')
    obj.check_library = lambda auth: {'text': 'library', 'install': False}
    states = []
    obj._state = states.append

    def run(scripts):
        obj.process_document_objects = lambda doc: scripts
        document.Objects = [values[3] for values in scripts.values()]
        status = obj.RunScript(True, True, str(tmp_path))
        return document, [str(item) for _, item in status.items], states
    run.installed = tmp_path / 'installed'
    return run


def test_an_install_run_schedules_the_new_sources(install):
    old, same = Script('a'), Script('b')
    document, status, states = install({
        'a': ['PY3', 'CSC_One', 'One', old, '# Version: 261216'],
        'b': ['PY3', 'CSC_Two', 'Two', same, '# Version: 261201']})
    assert old.calls == [] and len(document.scheduled) == 1
    assert 'New source for 1 components: CSC_One. They get it when this run is over.' in status
    assert status[-1].startswith('Installed. The components on the canvas get their new source now')
    assert list(install.installed.rglob('*.ghuser')) and states[-1] == 'Updated'
    document.scheduled[0](document)
    assert old.compiled == '# Version: 261217\nnew one\n' and same.calls == []


def test_an_install_run_without_a_new_source_schedules_nothing(install):
    script = Script('a')
    document, status, _ = install({'a': ['PY3', 'CSC_One', 'One', script, '# Version: 261217']})
    assert document.scheduled == [] and script.calls == []
    assert status[-1] == 'All updates installed successfully!'


def test_an_old_script_component_stops_the_install_run(install):
    one, old = Script('a'), Script('b')
    document, status, _ = install({
        'a': ['PY3', 'CSC_One', 'One', one, '# Version: 261216'],
        'b': ['GHPY', 'CSC_Two', 'Two', old, '# Version: 251001']})
    assert document.scheduled == [] and one.calls == old.calls == []
    assert 'CSC_Two is an old script component' in status[-1]
    assert not list(install.installed.rglob('*.ghuser'))
