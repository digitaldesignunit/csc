/**
 * The pure parts of the component page (plan P11 stage 1, decisions 8.101,
 * 8.102, 8.118): the chips of the header strip, the banners, the facts of the
 * two groups, which actions the Actions menu offers a caller, and the merge of
 * the timeline with the lineage events for the History card.
 *
 * Nothing here reads the DOM or the session: the backend decides what a caller
 * may do, these functions only choose what to show.
 */
import { EXIT_KIND_LABELS, ORIGIN_KIND_LABELS, STATUS_LABELS, vocabLabel } from '@/generated/Vocab'
import { conditionLabel } from '@/components/components/componentDetailShared'
import { formatDay } from '@/lib/utils'
import { everPublished } from '@/lib/everPublished'
import { CUTTABLE_EXIT_KINDS, TERMINAL_EXIT_KINDS, WORKS_ORIGIN_KINDS } from '@/lib/lineage'

type Origin = {
  kind?: string | null
  planned?: boolean | null
  at?: string | null
  at_precision?: string | null
} | null | undefined

type Exit = { kind: string; at?: string | null; at_precision?: string | null; recorded_by_user_id?: string | null } | null | undefined

export type IdentityLike = {
  origin?: Origin
  exit?: Exit
  withdrawn?: { at?: string | null; reason?: string | null; duplicate_of?: string | null } | null
  is_reserved?: boolean | null
  is_public?: boolean | null
  current_snapshot_id?: string | null
  remaining?: number | null
  dataset?: string | null
  created_by_user_id?: string | null
  /** response-only: the undo of the deinstall act is open (8.115 a) */
  can_undo_deinstall?: boolean | null
  /** response-only: a draft or pending version exists (8.195); told to the members of the dataset and admins */
  has_open_snapshot?: boolean | null
  /** the id of the user who reserved the element; not sent to an anonymous caller (8.101) */
  reserved?: string | null
}

export { formatDay }

/**
 * Who may add evidence to an element (the "Add evidence" button): a signed-in
 * administrator or contributor of its dataset, while the element is not
 * withdrawn and was published once (`everPublished`, decision 8.193: a
 * current version is not needed, so an element whose versions are all
 * withdrawn qualifies). The backend decides in the end.
 */
export function canAddEvidence(input: {
  signedIn: boolean
  isAdmin: boolean
  roles: readonly string[]
  withdrawn?: unknown
  currentSnapshotId?: string | null
  /** the rows of `GET /identities/{id}/snapshots`; without them the current version decides */
  versions?: readonly { status?: string | null }[] | null
}): boolean {
  return input.signedIn
    && (input.isAdmin || input.roles.includes('contributor'))
    && !input.withdrawn
    && everPublished({ currentSnapshotId: input.currentSnapshotId, versions: input.versions })
}

// CHIPS -------------------------------------------------------------------------
export type ChipTone = 'neutral' | 'good' | 'info' | 'warn' | 'bad'
export type Chip = { label: string; tone: ChipTone; title?: string }

export function statusChip(snapshot: { status?: string | null }): Chip {
  const status = snapshot.status ?? 'published'
  if (status === 'published') return { label: 'Published', tone: 'good' }
  const label = vocabLabel(STATUS_LABELS, status)
  return { label: label.charAt(0).toUpperCase() + label.slice(1), tone: status === 'rejected' ? 'bad' : 'warn' }
}

/** Where the piece is: in place (identified in its works, not yet deinstalled),
 *  recovered (taken out of its works by a deinstallation or a demolition, in
 *  circulation; 8.204), in circulation, or the kind of its exit. The circulation
 *  value `deinstalled` of the filters and the analytics keeps its label "Not in
 *  place". */
export function circulationChip(identity: IdentityLike): Chip {
  const exit = identity.exit
  if (exit) {
    const when = formatDay(exit.at, exit.at_precision)
    return {
      label: vocabLabel(EXIT_KIND_LABELS, exit.kind),
      tone: 'warn',
      title: when ? `Left circulation on ${when}` : 'Left circulation',
    }
  }
  const origin = identity.origin
  if (origin?.planned) {
    return { label: 'In place', tone: 'info', title: 'Identified in its construction work, not yet deinstalled' }
  }
  if (origin?.kind && (WORKS_ORIGIN_KINDS as string[]).includes(origin.kind)) {
    return { label: 'Recovered', tone: 'neutral', title: 'Taken out of its construction work, in circulation' }
  }
  return { label: 'In circulation', tone: 'neutral' }
}

/** The status and circulation chips of the header strip. A withdrawn component
 *  gets one chip, "Withdrawn" (with "as duplicate" when it names the component it
 *  duplicates), in place of the two: its snapshot status and its circulation say
 *  nothing more (8.203). The withdrawal banner stays. */
export function stateChips(identity: IdentityLike, snapshot: { status?: string | null }): Chip[] {
  if (identity.withdrawn) {
    return [{
      label: identity.withdrawn.duplicate_of ? 'Withdrawn as duplicate' : 'Withdrawn',
      tone: 'bad',
    }]
  }
  return [statusChip(snapshot), circulationChip(identity)]
}

/** The condition chip: the grade with its label, or "not assessed". */
export function conditionChip(grade: number | null): Chip {
  if (grade === null) return { label: 'Condition not assessed', tone: 'neutral' }
  const tone: ChipTone = grade >= 3 ? 'good' : grade === 2 ? 'warn' : 'bad'
  return { label: `Condition ${conditionLabel(grade)}`, tone }
}

// BANNERS -----------------------------------------------------------------------
export type Banner = { id: string; tone: 'info' | 'warn' | 'bad'; text: string }

/** One sentence each, only what applies, nothing a chip already says. */
/**
 * "Not public": says who sees the piece (decision 8.131 e): every signed-in
 * user in a `catalog` dataset, only the members of the dataset and its
 * moderators in a `members` one.
 */
export function notPublicText(dataset: string | null | undefined, visibility: string | null | undefined): string {
  if (visibility === 'catalog') {
    return 'Not public: every signed-in user sees this component, visitors without an account do not.'
  }
  if (visibility === 'members') {
    return `Not public: only members of ${dataset ?? 'its dataset'} and the moderators see this component.`
  }
  return 'Not public: visitors without an account do not see this component.'
}

export function bannersOf(input: {
  identity: IdentityLike
  signedIn: boolean
  geometryFailed: boolean
  /** The visibility of the piece's dataset, when known. */
  datasetVisibility?: string | null
}): Banner[] {
  const { identity } = input
  const out: Banner[] = []
  if (identity.withdrawn) {
    // the reason is free text: it may end with a full stop of its own
    const given = (identity.withdrawn.reason ?? '').trim().replace(/[.!?]+$/, '')
    const reason = given ? `: ${given}` : ''
    out.push({
      id: 'withdrawn', tone: 'bad',
      text: `Withdrawn on ${formatDay(identity.withdrawn.at)}${reason}. Only members of its dataset see this record.`,
    })
  }
  if (identity.exit) {
    out.push({ id: 'exited', tone: 'warn', text: 'This component left circulation; its record stays.' })
  }
  if (input.signedIn && identity.is_public === false) {
    out.push({
      id: 'not-public', tone: 'info',
      text: notPublicText(identity.dataset, input.datasetVisibility),
    })
  }
  if (input.geometryFailed) {
    out.push({
      id: 'geometry', tone: 'bad',
      text: 'The geometry of this snapshot could not be processed: size, class and proxies describe the previous geometry.',
    })
  }
  return out
}

// FACTS -------------------------------------------------------------------------
export type Fact = {
  label: string
  value: string
  /** an identity unit of the inheritance marker (lineage) */
  inheritedUnit?: string
  /** an RGB triple, drawn as a swatch next to the value */
  swatch?: [number, number, number]
}

export type FactGroups = { component: Fact[]; state: Fact[] }

const CAPTURE_METHODS: Record<string, string> = {
  photogrammetry: 'Photogrammetry',
  lidar: 'LiDAR',
  structured_light: 'Structured light',
  manual: 'Manual',
}

/** The facts of the page in their two groups, without duplicates: what is true
 *  of the component, and what is true of this state. The recorder and the
 *  timestamps are history, not facts. */
export function factGroups(input: {
  identity: {
    original_function: string
    material: string
    trade_name?: string | null
    material_class?: string | null
    material_class_source?: string | null
    dataset?: string | null
    remaining?: number | null
  }
  snapshot: {
    shape_class?: string | null
    bbx?: number[] | null
    complexity?: number | null
    color?: number[] | null
    quantity?: number | null
    fragment?: boolean | null
    effective_from?: string | null
    effective_from_precision?: string | null
    capture?: { method?: string | null } | null
    notes?: string | null
  }
  functionLabel: string
  shapeClassLabel: string | null
  /** the materials list's label; the id where the list does not name it */
  materialLabel?: string | null
}): FactGroups {
  const { identity, snapshot } = input
  const quantity = typeof snapshot.quantity === 'number' && snapshot.quantity >= 1 ? snapshot.quantity : 1
  const component: Fact[] = [
    { label: 'Original function', value: input.functionLabel, inheritedUnit: 'original_function' },
    {
      label: 'Material',
      value: `${input.materialLabel || identity.material}${identity.trade_name ? ` (${identity.trade_name})` : ''}`,
      inheritedUnit: 'material',
    },
  ]
  if (identity.material_class) {
    component.push({
      label: 'Waste class',
      value: `${identity.material_class}${identity.material_class_source === 'assigned' ? ' (set by hand)' : ''}`,
    })
  }
  const remaining = identity.remaining
  if (remaining !== null && remaining !== undefined && quantity > 1) {
    component.push({
      label: 'Batch',
      value: `${quantity} recorded, ${quantity - remaining} drawn, ${remaining} remaining`,
    })
  } else if (quantity > 1) {
    component.push({ label: 'Quantity', value: String(quantity) })
  }
  if (snapshot.fragment) component.push({ label: 'Fragment', value: 'Yes, of a larger component' })
  if (identity.dataset) component.push({ label: 'Dataset', value: identity.dataset })

  const state: Fact[] = []
  if (input.shapeClassLabel) state.push({ label: 'Shape class', value: input.shapeClassLabel })
  const bbx = snapshot.bbx
  if (bbx && bbx.length >= 3 && bbx.some((v) => v > 0)) {
    state.push({ label: 'Size', value: `${bbx.slice(0, 3).map((v) => Math.round(v)).join(' x ')} mm` })
  }
  if (typeof snapshot.complexity === 'number') {
    state.push({ label: 'Complexity', value: String(snapshot.complexity) })
  }
  if (snapshot.color && snapshot.color.length >= 3) {
    const [r, g, b] = snapshot.color
    state.push({ label: 'Colour', value: `${r}/${g}/${b}`, swatch: [r, g, b] })
  }
  if (snapshot.effective_from) {
    state.push({
      label: 'Since',
      value: formatDay(snapshot.effective_from, snapshot.effective_from_precision),
    })
  }
  const method = snapshot.capture?.method
  if (method) state.push({ label: 'Capture', value: CAPTURE_METHODS[method] ?? method })
  if (snapshot.notes && snapshot.notes.trim()) state.push({ label: 'Notes', value: snapshot.notes.trim() })
  return { component, state }
}

// ACTIONS -----------------------------------------------------------------------
export type ActionKey =
  | 'pdf' | 'cero' | 'geometry' | 'locate' | 'cut' | 'draw' | 'state' | 'edit'
  | 'correct' | 'promote' | 'withdraw-version' | 'manage-versions'
  | 'exit' | 'undo-exit' | 'exit-set-by-pieces' | 'reenter'
  | 'deinstall' | 'undo-deinstall'
  | 'withdraw-component' | 'reinstate-component' | 'move' | 'delete-component'

export type VersionRow = {
  _id: string
  version: number
  status: string
  is_current?: boolean
  superseded_by?: string | null
  added_by_user_id?: string | null
}

export type ActionsInput = {
  identity: IdentityLike & { dataset?: string | null; created_by_user_id?: string | null }
  versions: VersionRow[]
  signedIn: boolean
  isModerator: boolean
  isContributor: boolean
  meId?: string | null
  hasGeometryFiles: boolean
  isCero: boolean
  /** the version rows were loaded; without them "published once" is not known, so no deletion is offered */
  versionsKnown?: boolean
}

const isLive = (row: VersionRow) => row.status === 'published' && !row.superseded_by

export type VersionMode = 'correct' | 'promote' | 'withdraw-version' | 'manage-versions'

/** Whether a version offers the caller something in the Actions menu's
 *  version dialogs: a row without an action for them is not listed. */
export function versionOffers(
  mode: VersionMode,
  row: VersionRow,
  caller: { isModerator: boolean; isContributor: boolean; meId?: string | null; identityWithdrawn?: boolean },
): boolean {
  const author = !!caller.meId && row.added_by_user_id === caller.meId
  switch (mode) {
    case 'correct':
      // a withdrawn element stays out of circulation (8.190): reinstate it first
      return caller.isContributor && isLive(row) && !caller.identityWithdrawn
    case 'promote':
      return caller.isModerator && isLive(row) && !row.is_current
    case 'withdraw-version':
      return caller.isModerator && row.status === 'published'
    default:
      // the author's own draft, pending or rejected version; a moderator's
      // publish, reject, reinstate and delete
      if (['draft', 'pending', 'rejected'].includes(row.status)) return caller.isModerator || author
      return row.status === 'withdrawn' && caller.isModerator
  }
}

/** What the Actions menu offers, by group, for a caller (the backend checks
 *  again). The group order is the order shown. */
export function availableActions(input: ActionsInput): { record: ActionKey[]; moderate: ActionKey[] } {
  const { record, moderate, blocked } = actionPlan(input)
  return { record: record.filter((key) => !(key in blocked)), moderate: moderate.filter((key) => !(key in blocked)) }
}

/** Why an action the caller has the right to is not usable now: the state of the
 *  element refuses it (a 409), so the menu shows it disabled with the reason
 *  instead of letting the user fill in a form (decisions 8.195, #47). */
export type BlockedActions = Partial<Record<ActionKey, string>>

export const OPEN_VERSION_REASON =
  'A snapshot of this component is waiting for review (draft or pending). Publish, reject or delete it first.'
export const RESERVED_REASON = 'This batch is reserved by someone else; only they or a moderator draw from it.'

/** `availableActions` with the blocked ones kept in their place, and their reasons. */
export function actionPlan(input: ActionsInput): {
  record: ActionKey[]
  moderate: ActionKey[]
  blocked: BlockedActions
} {
  const { identity, versions, isModerator, isContributor, meId } = input
  const record: ActionKey[] = ['pdf']
  if (input.isCero) record.push('cero')
  const moderate: ActionKey[] = []
  const blocked: BlockedActions = {}
  if (!input.signedIn) return { record, moderate, blocked }

  if (input.hasGeometryFiles) record.push('geometry')
  record.push('locate')
  const exit = identity.exit
  // published once, not "has a current version" (8.193): the backend's `identity_ever_published`
  const published = everPublished({ currentSnapshotId: identity.current_snapshot_id, versions })
  const withdrawn = !!identity.withdrawn
  const batch = typeof identity.remaining === 'number'
  // a draft or pending version of the element, told by the server (8.195)
  const open = identity.has_open_snapshot === true
  // a cut starts from a piece in circulation or one already cut (8.34); an
  // installed, returned or lost piece re-enters first. The rule is the backend's (`cut_refusal`):
  // published once (8.193), not withdrawn. A component whose current snapshot was withdrawn is cut
  // too: `?expand=shallow` answers for it (8.202), and a batch stays a batch (8.205)
  const cuttable = !withdrawn && published
    && (!exit || CUTTABLE_EXIT_KINDS.includes(exit.kind))
  if (cuttable && isContributor) {
    if (!batch) record.push('cut')
    else if ((identity.remaining ?? 0) > 0) {
      record.push('draw')
      // `check_draw_rights`: a reserved batch is drawn from by the reserving user or a moderator
      if (identity.reserved && identity.reserved !== meId && !isModerator) blocked.draw = RESERVED_REASON
    }
  }
  if (isContributor && !withdrawn && !exit && published) {
    record.push('state')
    if (open) blocked.state = OPEN_VERSION_REASON
  }
  // the edit page's rule (8.9, 3.2.2, 8.193 b): a moderator edits any version, also of a withdrawn
  // element; the creator while nothing was ever published
  const canEdit = isModerator || (!published && !!meId && identity.created_by_user_id === meId)
  if (canEdit) record.push('edit')

  const caller = { isModerator, isContributor, meId, identityWithdrawn: withdrawn }
  const offered = (mode: VersionMode) => versions.some((row) => versionOffers(mode, row, caller))
  if (offered('correct')) {
    moderate.push('correct')
    if (open) blocked.correct = OPEN_VERSION_REASON
  }
  if (offered('promote')) moderate.push('promote')
  if (offered('withdraw-version')) moderate.push('withdraw-version')
  if (offered('manage-versions')) moderate.push('manage-versions')

  if (isModerator && !withdrawn) {
    const serverSet = !!exit && !exit.recorded_by_user_id
    if (!exit && published) moderate.push('exit')
    if (exit && !serverSet) moderate.push('undo-exit')
    if (exit && serverSet) moderate.push('exit-set-by-pieces')
    if (exit && !TERMINAL_EXIT_KINDS.includes(exit.kind)) moderate.push('reenter')
    const works = !!identity.origin?.kind && (WORKS_ORIGIN_KINDS as string[]).includes(identity.origin.kind)
    if (works) {
      const inPlace = identity.origin?.planned === true
      const authoredExit = !!exit && !!exit.recorded_by_user_id
      if (inPlace && !authoredExit) moderate.push('deinstall')
      // only while the deinstall act can be taken back: the backend says so
      if (!inPlace && identity.can_undo_deinstall === true) moderate.push('undo-deinstall')
    }
  }
  // an element is moved by a moderator of its dataset, withdrawn or not (8.191); the destination
  // is chosen in the dialog (a moderator of that one too)
  if (isModerator) moderate.push('move')
  // withdrawing needs a published element; one nothing of which was published is deleted
  // instead (`delete_identity`, 8.192): its creator or a moderator
  if (published || withdrawn) {
    if (isModerator) moderate.push(withdrawn ? 'reinstate-component' : 'withdraw-component')
  } else if (input.versionsKnown !== false && (isModerator || (!!meId && identity.created_by_user_id === meId))) {
    moderate.push('delete-component')
  }
  return { record, moderate, blocked }
}

// HISTORY -----------------------------------------------------------------------
export type Layers = { lineage: boolean; states: boolean; evidence: boolean }

export type HistoryEvent = {
  kind: string
  at?: string | null
  precision?: string | null
  section?: string
  [key: string]: unknown
}

export type LineageEvent = HistoryEvent & {
  kind: 'lineage'
  direction: 'from' | 'into'
  /** the related identities, number and id */
  related: { id: string; catalogNumber?: number | null }[]
}

/** The lineage events of this identity, from its relatives: "cut from #700"
 *  (its own start) and "cut into #812, #813" (the date its children began). A
 *  piece with several parents was assembled from them. */
export function lineageEvents(input: {
  startedAt: string | null | undefined
  parents: { id: string; catalogNumber?: number | null }[]
  children: { id: string; catalogNumber?: number | null; at?: string | null }[]
}): LineageEvent[] {
  const out: LineageEvent[] = []
  if (input.parents.length > 0) {
    out.push({
      kind: 'lineage', direction: 'from', at: input.startedAt ?? null, precision: 'day',
      section: 'history', related: input.parents,
    })
  }
  // children that began on the same day are one event ("cut into #812, #813")
  const byDay = new Map<string, LineageEvent>()
  for (const child of input.children) {
    const day = child.at ? child.at.slice(0, 10) : 'unknown'
    const event = byDay.get(day) ?? {
      kind: 'lineage', direction: 'into' as const, at: child.at ?? null, precision: 'day',
      section: 'history', related: [],
    }
    event.related.push({ id: child.id, catalogNumber: child.catalogNumber })
    byDay.set(day, event)
  }
  out.push(...byDay.values())
  return out
}

const LAYER_OF: Record<string, keyof Layers | null> = {
  lineage: 'lineage',
  snapshot: 'states',
  evidence: 'evidence',
}

/** The timeline and the lineage events as one list per section, the layers
 *  applied; dated events in order, undated ones at the start of their section.
 *  The origin, the deinstallation and the exit belong to no layer: they are
 *  always there. */
export function mergeHistory(
  events: HistoryEvent[],
  lineage: LineageEvent[],
  layers: Layers,
): { id: string; rows: HistoryEvent[] }[] {
  // a plain record change is in the collapsed change history, not here
  const all = [...events, ...lineage].filter((event) => {
    if (event.kind === 'metadata_changed') return false
    const layer = LAYER_OF[event.kind]
    return layer ? layers[layer] : true
  })
  const sections = ['before_cataloguing', 'history', 'after_leaving_circulation']
  return sections
    .map((id) => {
      const rows = all.filter((e) => (e.section ?? 'history') === id)
      // the timeline is in order already; only the lineage events need a place
      const placed = rows.filter((e) => e.kind !== 'lineage')
      for (const event of rows.filter((e) => e.kind === 'lineage')) {
        const index = event.at ? placed.findIndex((e) => !!e.at && String(e.at) > String(event.at)) : 0
        if (index === -1) placed.push(event)
        else placed.splice(index, 0, event)
      }
      return { id, rows: placed }
    })
    .filter((section) => section.rows.length > 0)
}

/** What the History list adds after "Snapshot v1": the status when it is not
 *  published, whether it was corrected or is a correction, and "withdrawn" only
 *  once --- a withdrawn snapshot has the status and the flag (8.203). */
export function snapshotEventNotes(e: {
  status?: string | null
  corrected?: unknown
  corrects?: unknown
  withdrawn?: unknown
}): string {
  const notes: string[] = []
  if (e.status && e.status !== 'published') notes.push(e.status)
  if (e.corrected) notes.push('replaced by a correction')
  if (e.corrects) notes.push('a correction')
  if (e.withdrawn && e.status !== 'withdrawn') notes.push('withdrawn')
  return notes.map((note) => `, ${note}`).join('')
}

/** The label of an origin kind for the facts and the history. */
export function originLabel(kind: string | null | undefined): string {
  return vocabLabel(ORIGIN_KIND_LABELS, kind ?? 'unknown')
}
