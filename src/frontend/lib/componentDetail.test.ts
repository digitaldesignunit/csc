/**
 * The pure parts of the component page (plan P11 stage 1, 8.101, 8.102,
 * 8.115, 8.118): chips, banners, facts, the Actions menu per role, and the
 * History card's merge of the timeline and the lineage events.
 *
 * Run: npm test
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  OPEN_VERSION_REASON,
  RESERVED_REASON,
  actionPlan,
  availableActions,
  bannersOf,
  canAddEvidence,
  circulationChip,
  conditionChip,
  factGroups,
  formatDay,
  lineageEvents,
  mergeHistory,
  snapshotEventNotes,
  statusChip,
  stateChips,
  versionOffers,
  type ActionsInput,
  type HistoryEvent,
} from './componentDetail'

test('days are shown at day precision, never with seconds', () => {
  assert.equal(formatDay('2024-07-24T00:00:00Z', 'day'), '24.07.2024')
  assert.equal(formatDay('2024-07-24T00:00:00Z'), '24.07.2024')
  assert.equal(formatDay('2022-03-01T00:00:00Z', 'month'), '03.2022')
  assert.equal(formatDay('2022-03-01T00:00:00Z', 'year'), '2022')
  assert.equal(formatDay('2026-10-06T10:16:13Z', 'exact'), '06.10.2026')
  assert.equal(formatDay(null), '')
})

test('a withdrawn component has one state chip, "Withdrawn", in place of status and circulation (8.203)', () => {
  const published = { status: 'published' }
  assert.deepEqual(stateChips({}, published).map((c) => c.label), ['Published', 'In circulation'])
  const withdrawn = { withdrawn: { at: '2026-01-02T00:00:00Z', reason: 'a wrong scan' } }
  assert.deepEqual(stateChips(withdrawn, { status: 'withdrawn' }).map((c) => c.label), ['Withdrawn'])
  assert.deepEqual(
    stateChips({ withdrawn: { ...withdrawn.withdrawn, duplicate_of: 'x' }, exit: { kind: 'installed' } }, published)
      .map((c) => c.label),
    ['Withdrawn as duplicate'],
  )
})

test('a withdrawn snapshot names its status once in the History list (8.203)', () => {
  assert.equal(snapshotEventNotes({ status: 'withdrawn', withdrawn: true }), ', withdrawn')
  assert.equal(snapshotEventNotes({ status: 'withdrawn' }), ', withdrawn')
  assert.equal(snapshotEventNotes({ status: 'published', withdrawn: true }), ', withdrawn')
  assert.equal(snapshotEventNotes({ status: 'published' }), '')
  assert.equal(snapshotEventNotes({ status: 'pending', corrects: true }), ', pending, a correction')
  assert.equal(snapshotEventNotes({ status: 'withdrawn', withdrawn: true, corrected: true }), ', withdrawn, replaced by a correction')
})

test('the circulation chip: in place, recovered, in circulation, the exit', () => {
  assert.equal(circulationChip({ origin: { kind: 'deinstallation', planned: true } }).label, 'In place')
  assert.equal(circulationChip({ origin: { kind: 'deinstallation', planned: false } }).label, 'Recovered')
  assert.equal(circulationChip({ origin: { kind: 'demolition', planned: false } }).label, 'Recovered')
  assert.equal(circulationChip({ origin: { kind: 'offcut' } }).label, 'In circulation')
  assert.equal(circulationChip({}).label, 'In circulation')
  const exited = circulationChip({
    origin: { kind: 'deinstallation', planned: true },
    exit: { kind: 'installed', at: '2025-05-02T00:00:00Z' },
  })
  assert.equal(exited.label, 'Installed')
  assert.match(exited.title ?? '', /02\.05\.2025/)
})

test('the status and condition chips', () => {
  assert.deepEqual(statusChip({ status: 'published' }), { label: 'Published', tone: 'good' })
  assert.equal(statusChip({ status: 'pending' }).label, 'Pending')
  assert.equal(statusChip({ status: 'rejected' }).tone, 'bad')
  assert.equal(conditionChip(null).label, 'Condition not assessed')
  assert.equal(conditionChip(3).label, 'Condition 3 --- Good')
  assert.equal(conditionChip(1).tone, 'bad')
})

test('a banner only when it applies, one sentence each', () => {
  assert.deepEqual(bannersOf({ identity: { is_public: true }, signedIn: false, geometryFailed: false }), [])
  // not public is for someone who can see it: a member
  assert.deepEqual(bannersOf({ identity: { is_public: false }, signedIn: false, geometryFailed: false }), [])
  const notPublic = bannersOf({
    identity: { is_public: false, dataset: 'dbu_zirkus' }, signedIn: true, geometryFailed: false,
  })
  assert.equal(notPublic.length, 1)
  // no visibility known: the one thing that is true in both cases
  assert.equal(notPublic[0].text, 'Not public: visitors without an account do not see this component.')
  // a members dataset: its members and the moderators (8.131 e)
  const members = bannersOf({
    identity: { is_public: false, dataset: 'dbu_zirkus' }, signedIn: true, geometryFailed: false,
    datasetVisibility: 'members',
  })
  assert.match(members[0].text, /^Not public: only members of dbu_zirkus and the moderators see this component\.$/)
  // a catalog dataset: every signed-in user sees it
  const catalog = bannersOf({
    identity: { is_public: false, dataset: 'dbu_zirkus' }, signedIn: true, geometryFailed: false,
    datasetVisibility: 'catalog',
  })
  assert.match(catalog[0].text, /^Not public: every signed-in user sees this component/)
  assert.doesNotMatch(catalog[0].text, /only members/)
  const out = bannersOf({
    identity: { exit: { kind: 'split' }, withdrawn: { at: '2026-01-05T00:00:00Z', reason: 'duplicate' } },
    signedIn: true, geometryFailed: true,
  })
  assert.deepEqual(out.map((b) => b.id), ['withdrawn', 'exited', 'geometry'])
  assert.match(out[0].text, /^Withdrawn on 05\.01\.2026: duplicate\./)
  // a reason that ends with a full stop does not double it
  const stopped = bannersOf({
    identity: { withdrawn: { at: '2026-01-05T00:00:00Z', reason: 'Recorded by mistake. ' } },
    signedIn: true, geometryFailed: false,
  })
  assert.match(stopped[0].text, /^Withdrawn on 05\.01\.2026: Recorded by mistake\. Only members/)
  // the exit kind is the chip's job, not the banner's
  assert.doesNotMatch(out[1].text, /Split/)
})

const IDENTITY = { original_function: 'IfcBeam', material: 'concrete', material_class: '17 01 01', dataset: 'dbu_zirkus' }
const SNAPSHOT = {
  shape_class: 'linear', bbx: [4457.2, 644, 601.4], complexity: 1, color: [168, 168, 168],
  effective_from: '2024-07-24T00:00:00Z', effective_from_precision: 'day', capture: { method: 'photogrammetry' },
}

test('the facts in two groups, without the recorder or timestamps', () => {
  const groups = factGroups({ identity: IDENTITY, snapshot: SNAPSHOT, functionLabel: 'Beam', shapeClassLabel: 'Linear' })
  assert.deepEqual(groups.component.map((f) => f.label), ['Original function', 'Material', 'Waste class', 'Dataset'])
  // the material by its id until the materials list names it
  assert.equal(groups.component.find((f) => f.label === 'Material')?.value, 'concrete')
  assert.deepEqual(groups.state.map((f) => f.label),
    ['Shape class', 'Size', 'Complexity', 'Colour', 'Since', 'Capture'])
  assert.equal(groups.state.find((f) => f.label === 'Size')?.value, '4457 x 644 x 601 mm')
  assert.equal(groups.state.find((f) => f.label === 'Since')?.value, '24.07.2024')
  const all = [...groups.component, ...groups.state].map((f) => f.label.toLowerCase())
  assert.ok(!all.some((label) => /added|created|modified|snapshot id/.test(label)))
})

test('a batch has its line, a trade name joins the material label, notes are a state fact', () => {
  const groups = factGroups({
    identity: { ...IDENTITY, material: 'autoclaved_aerated_concrete', trade_name: 'ExampleBlock', remaining: 354 },
    snapshot: { ...SNAPSHOT, quantity: 356, fragment: true, notes: ' catalogue note ' },
    functionLabel: 'Wall', shapeClassLabel: 'Planar', materialLabel: 'Autoclaved aerated concrete',
  })
  assert.equal(groups.component.find((f) => f.label === 'Material')?.value, 'Autoclaved aerated concrete (ExampleBlock)')
  assert.equal(groups.component.find((f) => f.label === 'Batch')?.value, '356 recorded, 2 drawn, 354 remaining')
  assert.ok(groups.component.find((f) => f.label === 'Fragment'))
  assert.equal(groups.state.find((f) => f.label === 'Notes')?.value, 'catalogue note')
  // a plain quantity without a batch line
  const plain = factGroups({
    identity: IDENTITY, snapshot: { ...SNAPSHOT, quantity: 3 }, functionLabel: 'Beam', shapeClassLabel: null,
  })
  assert.equal(plain.component.find((f) => f.label === 'Quantity')?.value, '3')
  assert.equal(plain.state.some((f) => f.label === 'Shape class'), false)
})

const VERSIONS = [
  { _id: 'a', version: 0, status: 'published', is_current: false, superseded_by: 'b' },
  { _id: 'b', version: 1, status: 'published', is_current: true },
]

function input(over: Partial<ActionsInput> = {}): ActionsInput {
  return {
    identity: { current_snapshot_id: 'b', origin: { kind: 'deinstallation', planned: false } },
    versions: VERSIONS, signedIn: true, isModerator: false, isContributor: false,
    hasGeometryFiles: true, isCero: true, ...over,
  }
}

test('a visitor gets the passport editions and nothing else', () => {
  assert.deepEqual(availableActions(input({ signedIn: false })), { record: ['pdf', 'cero'], moderate: [] })
  assert.deepEqual(availableActions(input({ signedIn: false, isCero: false })), { record: ['pdf'], moderate: [] })
})

test('a signed-in user without a role records nothing and moderates nothing', () => {
  assert.deepEqual(availableActions(input()), { record: ['pdf', 'cero', 'geometry', 'locate'], moderate: [] })
})

test('a contributor cuts, records a state and corrects a live version', () => {
  const got = availableActions(input({ isContributor: true }))
  assert.deepEqual(got.record, ['pdf', 'cero', 'geometry', 'locate', 'cut', 'state'])
  assert.deepEqual(got.moderate, ['correct'])
})

test('a batch is drawn from while pieces remain, not cut', () => {
  const batch = (remaining: number) => availableActions(input({
    isContributor: true,
    identity: { current_snapshot_id: 'b', remaining, origin: { kind: 'deinstallation', planned: true } },
  }))
  assert.ok(batch(5).record.includes('draw') && !batch(5).record.includes('cut'))
  assert.ok(!batch(0).record.includes('draw') && !batch(0).record.includes('cut'))
})

test('a moderator gets the moderate group by what the piece allows', () => {
  const open = input({
    isModerator: true, isContributor: true,
    identity: { current_snapshot_id: 'b', origin: { kind: 'deinstallation', planned: false }, can_undo_deinstall: true },
  })
  const got = availableActions(open)
  assert.deepEqual(got.moderate, ['correct', 'withdraw-version', 'exit', 'undo-deinstall', 'move', 'withdraw-component'])
  assert.ok(got.record.includes('edit'))
  // the undo is offered only while the backend says the deinstall act can be taken back (8.115 a)
  for (const flag of [false, undefined, null]) {
    const closed = availableActions(input({
      isModerator: true,
      identity: { current_snapshot_id: 'b', origin: { kind: 'deinstallation', planned: false }, can_undo_deinstall: flag },
    }))
    assert.ok(!closed.moderate.includes('undo-deinstall'), String(flag))
  }
  // an in-place piece: record the deinstallation; a live older version can be made current
  const inPlace = availableActions(input({
    isModerator: true,
    identity: { current_snapshot_id: 'b', origin: { kind: 'deinstallation', planned: true } },
    versions: [
      { _id: 'a', version: 0, status: 'published', is_current: false },
      { _id: 'b', version: 1, status: 'published', is_current: true },
    ],
  }))
  assert.ok(inPlace.moderate.includes('deinstall') && inPlace.moderate.includes('promote'))
  assert.ok(!inPlace.moderate.includes('undo-deinstall'))
})

test('exits: undo what was recorded, re-enter what can come back, explain what the pieces set', () => {
  const exited = (exit: { kind: string; recorded_by_user_id?: string | null }) => availableActions(input({
    isModerator: true, identity: { current_snapshot_id: 'b', exit, origin: { kind: 'offcut' } },
  })).moderate
  assert.deepEqual(exited({ kind: 'installed', recorded_by_user_id: 'u1' }),
    ['withdraw-version', 'undo-exit', 'reenter', 'move', 'withdraw-component'])
  assert.ok(exited({ kind: 'split' }).includes('exit-set-by-pieces'))
  assert.ok(!exited({ kind: 'recycled', recorded_by_user_id: 'u1' }).includes('reenter'))
})

test('a withdrawn piece can only be reinstated', () => {
  const got = availableActions(input({
    isModerator: true, isContributor: true,
    identity: { current_snapshot_id: 'b', withdrawn: { at: '2026-01-01T00:00:00Z' } },
  }))
  assert.deepEqual(got.moderate.filter((k) => k.includes('component')), ['reinstate-component'])
  // a moderator still moves it (8.191) and edits its versions (8.193 b)
  assert.ok(got.moderate.includes('move') && got.record.includes('edit'))
  assert.ok(!got.record.includes('state') && !got.record.includes('cut'))
  // no correction either: it would publish a new state of a withdrawn element (8.190 amended)
  assert.ok(!got.moderate.includes('correct'))
})

test('Correct a version is offered again once the element is reinstated (8.190)', () => {
  const live = { _id: 'a', version: 0, status: 'published', is_current: true }
  const caller = { isModerator: true, isContributor: true, meId: 'u9' }
  assert.equal(versionOffers('correct', live, caller), true)
  assert.equal(versionOffers('correct', live, { ...caller, identityWithdrawn: true }), false)
  assert.equal(versionOffers('correct', live, { ...caller, identityWithdrawn: false }), true)
  // the other version dialogs are unchanged on a withdrawn element
  assert.equal(versionOffers('withdraw-version', live, { ...caller, identityWithdrawn: true }), true)
})

test('unfinished versions are managed by their author or a moderator', () => {
  const versions = [...VERSIONS, { _id: 'c', version: 2, status: 'pending', added_by_user_id: 'u1' }]
  assert.ok(availableActions(input({ versions, meId: 'u1' })).moderate.includes('manage-versions'))
  assert.ok(!availableActions(input({ versions, meId: 'u2' })).moderate.includes('manage-versions'))
  assert.ok(availableActions(input({ versions, meId: 'u2', isModerator: true })).moderate.includes('manage-versions'))
})

test('a version dialog lists only the versions the caller can act on', () => {
  const live = { _id: 'a', version: 0, status: 'published', is_current: false }
  const current = { _id: 'b', version: 1, status: 'published', is_current: true }
  const corrected = { _id: 'x', version: 2, status: 'published', superseded_by: 'b' }
  const mine = { _id: 'c', version: 3, status: 'draft', added_by_user_id: 'u1' }
  const theirs = { _id: 'd', version: 4, status: 'pending', added_by_user_id: 'u2' }
  const withdrawn = { _id: 'e', version: 5, status: 'withdrawn', added_by_user_id: 'u2' }
  const contributor = { isModerator: false, isContributor: true, meId: 'u1' }
  const moderator = { isModerator: true, isContributor: true, meId: 'u9' }
  const rows = [live, current, corrected, mine, theirs, withdrawn]
  const ids = (mode: Parameters<typeof versionOffers>[0], caller: typeof contributor) =>
    rows.filter((row) => versionOffers(mode, row, caller)).map((row) => row._id)
  assert.deepEqual(ids('correct', contributor), ['a', 'b'])               // live versions only
  assert.deepEqual(ids('promote', contributor), [])                      // a moderator's act
  assert.deepEqual(ids('promote', moderator), ['a'])                     // not the current one
  assert.deepEqual(ids('withdraw-version', moderator), ['a', 'b', 'x'])
  assert.deepEqual(ids('withdraw-version', contributor), [])
  assert.deepEqual(ids('manage-versions', contributor), ['c'])           // only their own draft
  assert.deepEqual(ids('manage-versions', moderator), ['c', 'd', 'e'])
  // a caller with nothing to act on gets no entry at all
  const reader = { isModerator: false, isContributor: false, meId: 'u7' }
  const got = availableActions(input({ versions: rows, ...reader }))
  assert.deepEqual(got.moderate, [])
})

test('a cut starts from a piece in circulation or one already cut (8.34)', () => {
  const cut = (exit?: { kind: string; recorded_by_user_id?: string | null }) =>
    availableActions(input({
      isContributor: true, identity: { current_snapshot_id: 'b', exit, origin: { kind: 'offcut' } },
    })).record.includes('cut')
  assert.equal(cut(), true)
  assert.equal(cut({ kind: 'split' }), true)                  // cut again
  assert.equal(cut({ kind: 'merged' }), true)
  for (const kind of ['installed', 'returned', 'lost']) assert.equal(cut({ kind, recorded_by_user_id: 'u1' }), false, kind)
  for (const kind of ['recycled', 'disposed']) assert.equal(cut({ kind, recorded_by_user_id: 'u1' }), false, kind)
  // a batch is drawn from by the same rule
  const draw = (exit?: { kind: string }) => availableActions(input({
    isContributor: true, identity: { current_snapshot_id: 'b', remaining: 3, exit, origin: { kind: 'offcut' } },
  })).record.includes('draw')
  assert.equal(draw(), true)
  assert.equal(draw({ kind: 'installed' }), false)
})

test('Edit details: a moderator, or the creator while nothing is published (8.9)', () => {
  const edit = (over: Partial<ActionsInput>) => availableActions(input(over)).record.includes('edit')
  const unpublished = { created_by_user_id: 'u1' }
  assert.equal(edit({ isModerator: true }), true)
  assert.equal(edit({ identity: unpublished, versions: [], meId: 'u1' }), true)           // the creator, unpublished
  assert.equal(edit({ identity: unpublished, versions: [], meId: 'u2' }), false)          // someone else
  assert.equal(edit({ identity: { ...unpublished, current_snapshot_id: 'b' }, meId: 'u1' }), false)   // published
  // every version withdrawn: published once, so the creator is out (8.193, #46)
  assert.equal(edit({ identity: unpublished, versions: [{ _id: 'a', version: 0, status: 'withdrawn' }], meId: 'u1' }), false)
  assert.equal(edit({ isContributor: true, meId: 'u3' }), false)            // a contributor is not enough
  // a moderator edits the versions of a withdrawn element too (8.193 b, #48 case 5)
  assert.equal(edit({ isModerator: true, identity: { withdrawn: { at: '2026-01-01T00:00:00Z' } } }), true)
})

const WITHDRAWN_VERSIONS = [
  { _id: 'a', version: 0, status: 'withdrawn' },
  { _id: 'b', version: 1, status: 'withdrawn' },
]

test('a component whose snapshots are all withdrawn was published once (8.193): state, exit, cut, no deletion', () => {
  const got = availableActions(input({
    isModerator: true, isContributor: true, versions: WITHDRAWN_VERSIONS,
    identity: { current_snapshot_id: null, origin: { kind: 'offcut' } },
  }))
  assert.ok(got.record.includes('state'))
  // the backend cuts it (published once, `cut_refusal`) and `?expand=shallow` answers for it (8.202)
  assert.ok(got.record.includes('cut'))
  assert.ok(got.moderate.includes('exit'))
  assert.ok(got.moderate.includes('withdraw-component'))
  assert.ok(!got.moderate.includes('delete-component'))
})

test('a batch whose current snapshot was withdrawn is drawn from, not cut (8.205)', () => {
  const got = availableActions(input({
    isContributor: true, versions: WITHDRAWN_VERSIONS,
    identity: { current_snapshot_id: null, remaining: 4, origin: { kind: 'offcut' } },
  }))
  assert.ok(got.record.includes('draw') && !got.record.includes('cut'))
})

test('a never published element is deleted, not withdrawn (8.192, #47 case 5)', () => {
  const draft = [{ _id: 'a', version: 0, status: 'draft', added_by_user_id: 'u1' }]
  const base = { current_snapshot_id: null, created_by_user_id: 'u1', origin: { kind: 'offcut' } }
  const mod = availableActions(input({ isModerator: true, versions: draft, identity: base, meId: 'u9' }))
  assert.ok(mod.moderate.includes('delete-component'))
  assert.ok(!mod.moderate.includes('withdraw-component') && !mod.moderate.includes('exit'))
  // its creator too, a contributor who is not the creator no
  const creator = availableActions(input({ isContributor: true, versions: draft, identity: base, meId: 'u1' }))
  assert.ok(creator.moderate.includes('delete-component'))
  const other = availableActions(input({ isContributor: true, versions: draft, identity: base, meId: 'u2' }))
  assert.ok(!other.moderate.includes('delete-component'))
  // published: the other way round
  const published = availableActions(input({ isModerator: true, identity: { current_snapshot_id: 'b' } }))
  assert.ok(published.moderate.includes('withdraw-component') && !published.moderate.includes('delete-component'))
  // the version rows did not load: published once is not known, nothing is offered for deletion
  const unknown = availableActions(input({
    isModerator: true, versions: [], versionsKnown: false, identity: { ...base },
  }))
  assert.ok(!unknown.moderate.includes('delete-component'))
})

test('an element is moved by a moderator only, withdrawn or not (8.191)', () => {
  const move = (over: Partial<ActionsInput>) => availableActions(input(over)).moderate.includes('move')
  assert.equal(move({ isModerator: true }), true)
  assert.equal(move({ isModerator: true, identity: { withdrawn: { at: '2026-01-01T00:00:00Z' }, current_snapshot_id: 'b' } }), true)
  assert.equal(move({ isContributor: true }), false)
  assert.equal(move({ isModerator: true, signedIn: false }), false)
})

test('New snapshot and Correct wait while a version is open; the reason is given (8.195, #47)', () => {
  const plan = (open: boolean | undefined) => actionPlan(input({
    isContributor: true,
    identity: { current_snapshot_id: 'b', origin: { kind: 'offcut' }, has_open_snapshot: open },
  }))
  const closed = plan(false)
  assert.ok(closed.record.includes('state') && closed.moderate.includes('correct'))
  assert.deepEqual(closed.blocked, {})
  const open = plan(true)
  assert.ok(open.record.includes('state') && open.moderate.includes('correct'))      // kept in place
  assert.equal(open.blocked.state, OPEN_VERSION_REASON)
  assert.equal(open.blocked.correct, OPEN_VERSION_REASON)
  // the plain list leaves them out
  const offered = availableActions(input({
    isContributor: true,
    identity: { current_snapshot_id: 'b', origin: { kind: 'offcut' }, has_open_snapshot: true },
  }))
  assert.ok(!offered.record.includes('state') && !offered.moderate.includes('correct'))
  // not told (a caller outside the dataset, or the field missing): nothing is blocked
  assert.deepEqual(plan(undefined).blocked, {})
})

test('Draw waits for a batch reserved by someone else unless the caller moderates (#47 case 4)', () => {
  const batch = { current_snapshot_id: 'b', remaining: 3, origin: { kind: 'offcut' }, reserved: 'u2' }
  const plan = (over: Partial<ActionsInput>) => actionPlan(input({ isContributor: true, identity: batch, meId: 'u1', ...over }))
  assert.equal(plan({}).blocked.draw, RESERVED_REASON)
  assert.ok(plan({}).record.includes('draw'))
  assert.deepEqual(plan({ meId: 'u2' }).blocked, {})                           // the reserving user
  assert.deepEqual(plan({ isModerator: true }).blocked, {})                    // a moderator
  assert.deepEqual(plan({ identity: { ...batch, reserved: '' } }).blocked, {}) // nobody
})

const EVENTS: HistoryEvent[] = [
  { kind: 'origin', at: '1972-01-01T00:00:00Z', section: 'before_cataloguing' },
  { kind: 'evidence', at: '1974-01-01T00:00:00Z', section: 'before_cataloguing' },
  { kind: 'snapshot', at: '2025-06-15T00:00:00Z', section: 'history', version: 0 },
  { kind: 'evidence', at: '2025-06-16T00:00:00Z', section: 'history' },
  { kind: 'snapshot', at: '2026-08-01T00:00:00Z', section: 'history', version: 1 },
  { kind: 'exit', at: '2026-09-01T00:00:00Z', section: 'history' },
]
const ALL = { lineage: true, states: true, evidence: true }

test('lineage events: cut from the parents, cut into the children of one day', () => {
  const events = lineageEvents({
    startedAt: '2025-06-15T00:00:00Z',
    parents: [{ id: 'p', catalogNumber: 700 }],
    children: [
      { id: 'c1', catalogNumber: 812, at: '2026-05-17T10:00:00Z' },
      { id: 'c2', catalogNumber: 813, at: '2026-05-17T11:00:00Z' },
      { id: 'c3', catalogNumber: 814, at: '2026-06-01T09:00:00Z' },
    ],
  })
  assert.deepEqual(events.map((e) => [e.direction, e.related.map((r) => r.catalogNumber)]),
    [['from', [700]], ['into', [812, 813]], ['into', [814]]])
  assert.deepEqual(lineageEvents({ startedAt: null, parents: [], children: [] }), [])
})

test('the history puts lineage events in date order and the layers filter', () => {
  const lineage = lineageEvents({
    startedAt: null, parents: [], children: [{ id: 'c1', catalogNumber: 812, at: '2026-05-17T10:00:00Z' }],
  })
  const merged = mergeHistory(EVENTS, lineage, ALL)
  assert.deepEqual(merged.map((s) => s.id), ['before_cataloguing', 'history'])
  assert.deepEqual(merged[1].rows.map((e) => e.kind), ['snapshot', 'evidence', 'lineage', 'snapshot', 'exit'])

  const noEvidence = mergeHistory(EVENTS, lineage, { ...ALL, evidence: false })
  assert.ok(noEvidence.every((s) => s.rows.every((e) => e.kind !== 'evidence')))
  assert.deepEqual(noEvidence.map((s) => s.id), ['before_cataloguing', 'history'])   // the origin stays

  const noStates = mergeHistory(EVENTS, lineage, { ...ALL, states: false })
  assert.ok(noStates.every((s) => s.rows.every((e) => e.kind !== 'snapshot')))
  const noLineage = mergeHistory(EVENTS, lineage, { ...ALL, lineage: false })
  assert.ok(noLineage.every((s) => s.rows.every((e) => e.kind !== 'lineage')))
  // the origin, the deinstallation and the exit belong to no layer
  const none = mergeHistory(EVENTS, lineage, { lineage: false, states: false, evidence: false })
  assert.deepEqual(none.flatMap((s) => s.rows.map((e) => e.kind)), ['origin', 'exit'])
})

test('plain record changes are not listed: they stay in the change history', () => {
  const withChanges: HistoryEvent[] = [
    ...EVENTS,
    { kind: 'metadata_changed', at: '2026-08-15T00:00:00Z', section: 'history', paths: ['origin'] },
    { kind: 'metadata_changed', at: '2026-09-15T00:00:00Z', section: 'history', paths: ['current_snapshot_id'] },
  ]
  const merged = mergeHistory(withChanges, [], ALL)
  assert.ok(merged.every((s) => s.rows.every((e) => e.kind !== 'metadata_changed')))
  assert.deepEqual(merged[1].rows.map((e) => e.kind), ['snapshot', 'evidence', 'snapshot', 'exit'])
})

test('an undated lineage event sits at the start of its section', () => {
  const lineage = lineageEvents({ startedAt: null, parents: [{ id: 'p', catalogNumber: 1 }], children: [] })
  const merged = mergeHistory(EVENTS, lineage, ALL)
  assert.equal(merged[1].rows[0].kind, 'lineage')
})

test('"Add evidence" is for a signed-in contributor or administrator of a current, not withdrawn element', () => {
  const base = { signedIn: true, isAdmin: false, roles: ['contributor'], withdrawn: null, currentSnapshotId: 'v1' }
  assert.equal(canAddEvidence(base), true)
  assert.equal(canAddEvidence({ ...base, roles: ['moderator', 'contributor'] }), true)
  assert.equal(canAddEvidence({ ...base, isAdmin: true, roles: [] }), true)
  // not signed in, a reviewer only, a member without a role
  assert.equal(canAddEvidence({ ...base, signedIn: false }), false)
  assert.equal(canAddEvidence({ ...base, signedIn: false, isAdmin: true }), false)
  assert.equal(canAddEvidence({ ...base, roles: ['reviewer'] }), false)
  assert.equal(canAddEvidence({ ...base, roles: [] }), false)
  // withdrawn, or no current version yet
  assert.equal(canAddEvidence({ ...base, withdrawn: { at: '2026-01-01T00:00:00Z' } }), false)
  assert.equal(canAddEvidence({ ...base, currentSnapshotId: null }), false)
  assert.equal(canAddEvidence({ ...base, currentSnapshotId: undefined }), false)
  // every version withdrawn: published once, so evidence can be added (8.193)
  const allWithdrawn = { ...base, currentSnapshotId: null, versions: [{ status: 'withdrawn' }] }
  assert.equal(canAddEvidence(allWithdrawn), true)
  assert.equal(canAddEvidence({ ...allWithdrawn, versions: [{ status: 'draft' }] }), false)
  assert.equal(canAddEvidence({ ...allWithdrawn, withdrawn: { at: '2026-01-01T00:00:00Z' } }), false)
})
