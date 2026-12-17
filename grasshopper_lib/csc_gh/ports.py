"""The outputs of a script component, declared in its source (decision 8.112).

A component lists ``OUTPUTS = [(name, nickname, description), ...]`` in the
order ``RunScript`` returns them, and calls ``ensure_outputs`` from
``BeforeRunScript``. The helper makes the outputs of the component match:

* nothing to do (the declared outputs are there, in that order): only the
  descriptions are set, and the run goes on;
* otherwise an output with a declared name stays (with its wires), one that
  stands where a new name is declared is renamed in place, and what is
  missing is added at its place with the parameter Rhino's script component
  creates itself (``IGH_VariableParameterComponent.CreateParameter``, not a
  generic parameter: the component maps the returned values to its own
  variable parameters). The script component's own ``out`` output (first, a
  text) is left alone.

An output that is not declared was added by whoever works on the component,
and it stays; a component with several outputs then has to return a value for
it too (Rhino: "Output count mismatch"). ``CSC_Update`` removes such outputs
when it replaces the source.

That is a structural change, and none is made inside the running solution:
the helper schedules it (``GH_Document.ScheduleSolution``); the callback
changes the parameters, runs ``VariableParameterMaintenance`` and
``Params.OnParametersChanged`` and expires the solution. The current run
returns early (``status.ready`` is False, ``status.remark`` says why).

After the change the component is expired (``ExpireSolution(False)``) in the
callback, so the solution that follows solves it again. A second scheduled
pass makes sure of it: when the component has not run again with the matching
outputs, it is expired once more. If even that does not refresh it, the user
recomputes by hand (the remark says so).

The helper never blocks a component: it never raises, and after two tries that
did not make the outputs match it gives up with a remark and lets the run go
on with the outputs the component has.

Components import it in a guard (``try: from csc_gh.ports import
ensure_outputs`` / ``except ImportError: ensure_outputs = None``): without the
library the check is skipped and the component runs with the outputs it has.
RhinoCommon and Grasshopper are imported inside the functions, so the module
imports anywhere.
"""

import difflib

OWN_OUTPUT = 'out'          # the script component's own text output
MAX_TRIES = 2               # schedules of one signature before giving up

_TRIES = {}                 # component key -> number of schedules
_PROBLEMS = {}              # component key -> text of the last failure
_PENDING = {}               # healed, not yet solved again: component key -> 1
UPDATED = 'outputs updated - recompute if the result does not refresh'


class PortsStatus(object):
    """What ``ensure_outputs`` found: ``ready`` (the run may go on) and
    ``remark`` (a text for the user, or None)."""

    def __init__(self, ready, remark=None):
        self.ready = ready
        self.remark = remark

    def __repr__(self):
        return 'PortsStatus(ready=%r, remark=%r)' % (self.ready, self.remark)


def empty_tree():
    """One empty Grasshopper tree: an output without a result carries no
    data (not ``''``, not ``None``, which show as ``<empty>`` and ``<null>``).
    """
    import Grasshopper
    import System
    return Grasshopper.DataTree[System.Object]()


def nulls(outputs):
    """One null per output (None for one output, a tuple of None for
    several): the result of an item that failed in an item-access component,
    so the outputs keep their slots (decision 8.186)."""
    if len(outputs) <= 1:
        return None
    return tuple(None for _ in outputs)


def empty(outputs):
    """What ``RunScript`` returns when it stops early or has no result: an
    empty tree for one output, a tuple of empty trees for several, None for
    a component without outputs. A component carries the same few lines
    itself (``empty_outputs``), since the library may be the very thing that
    is missing."""
    if not len(outputs):
        return None
    trees = tuple(empty_tree() for _ in outputs)
    return trees[0] if len(trees) == 1 else trees


def own_offset(params):
    """1 when the first output is the script component's own ``out``."""
    if len(params) and params[0].Name == OWN_OUTPUT:
        return 1
    return 0


def declared_params(params, outputs):
    """The outputs (after ``out``) with the declared names and nicknames, in
    that order; None when one is missing. Outputs that are not declared may
    stand between or after them."""
    found = []
    for index in range(own_offset(params), len(params)):
        if len(found) == len(outputs):
            break
        param = params[index]
        name, nickname, _ = outputs[len(found)]
        if param.Name == name and param.NickName == nickname:
            found.append(param)
    return found if len(found) == len(outputs) else None


def set_descriptions(found, outputs):
    for param, (_, _, description) in zip(found, outputs):
        if param.Description != description:
            param.Description = description


def _key(component):
    try:
        return str(component.InstanceGuid)
    except Exception:
        return str(id(component))


def _interfaces(component):
    """``(component, variable-parameter component)``: ``ghenv.Component`` of a
    script component is both (it has ``Params`` and ``CreateParameter``), so
    the object itself serves; no cast is needed."""
    return component, component


def _output_side():
    from Grasshopper.Kernel import GH_ParameterSide
    return GH_ParameterSide.Output


def apply(component, outputs, side=None):
    """Keep, rename and add outputs until the declared ones are there in
    their order (the structural part; called from the scheduled callback,
    never from a running solution). Only a declared output that stands in the
    wrong place is removed (and added again at its place). Returns None."""
    plain, variable = _interfaces(component)
    side = _output_side() if side is None else side
    params = plain.Params.Output
    offset = own_offset(params)
    present = [params[i].Name for i in range(offset, len(params))]
    declared = [name for name, _, _ in outputs]
    # from the last to the first, so the positions before stay as they are
    for tag, i1, i2, j1, j2 in reversed(difflib.SequenceMatcher(
            None, present, declared, autojunk=False).get_opcodes()):
        shared = min(i2 - i1, j2 - j1)
        for index in reversed(range(i1 + shared, i2)):
            if present[index] in declared:
                plain.Params.UnregisterOutputParameter(params[index + offset])
        for step in range(shared, j2 - j1):
            position = offset + i1 + step
            param = variable.CreateParameter(side, position)
            plain.Params.RegisterOutputParam(param, position)
        for step in range(j2 - j1):
            param = params[offset + i1 + step]
            param.Name, param.NickName, param.Description = outputs[j1 + step]
    variable.VariableParameterMaintenance()
    plain.Params.OnParametersChanged()
    _PENDING[_key(component)] = 1
    plain.ExpireSolution(False)


def _schedule(component, outputs):
    """Hand ``apply`` to the document to run between solutions; False when
    there is no document (the component is not on a canvas)."""
    plain, _ = _interfaces(component)
    document = plain.OnPingDocument()
    if document is None:
        return False
    key = _key(component)

    from Grasshopper.Kernel import GH_Document

    def make_sure(_document):
        # the component has not run again with the matching outputs: expire
        # it once more (the first expire may have been lost)
        try:
            if _PENDING.pop(key, None):
                plain.ExpireSolution(False)
        except Exception as error:
            _PROBLEMS[key] = str(error)

    def callback(_document):
        try:
            apply(component, outputs)
            document.ScheduleSolution(
                5, GH_Document.GH_ScheduleDelegate(make_sure))
        except Exception as error:      # stays out of the solution
            _PROBLEMS[key] = str(error)

    document.ScheduleSolution(1, GH_Document.GH_ScheduleDelegate(callback))
    return True


def ensure_outputs(component, outputs):
    """Make sure ``component`` has the declared ``outputs`` (a list of
    ``(name, nickname, description)`` in return order). Never raises, never
    removes an output. Returns a ``PortsStatus``."""
    try:
        plain, _ = _interfaces(component)
        params = plain.Params.Output
        key = _key(component)
        found = declared_params(params, outputs)
        if found is not None:
            set_descriptions(found, outputs)
            _TRIES.pop(key, None)
            _PROBLEMS.pop(key, None)
            _PENDING.pop(key, None)         # solved again: healed
            return PortsStatus(True)
        if _TRIES.get(key, 0) >= MAX_TRIES:
            return PortsStatus(True, 'outputs could not be updated%s: the '
                               'component runs with the outputs it has'
                               % (' (%s)' % _PROBLEMS[key]
                                  if key in _PROBLEMS else ''))
        _TRIES[key] = _TRIES.get(key, 0) + 1
        if _schedule(component, outputs):
            return PortsStatus(False, UPDATED)
        apply(component, outputs)
        return PortsStatus(False, UPDATED)
    except Exception as error:
        return PortsStatus(True, 'output check skipped: %s' % error)
