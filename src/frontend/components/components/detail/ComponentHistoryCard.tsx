'use client'

/**
 * The History card (decision 8.102, 8.118, 8.140): lineage and timeline in one
 * place, as layers. Two renderings of the same data with the same toggles ---
 * List (the timeline with the lineage events; the default on a phone and the
 * accessible form) and Graph (the swimlane graph with its export; the default
 * on desktop).
 * Below: the change history (members; it names people, 8.101 M2) and a link to
 * the raw JSON and descriptors. The snapshots are not listed here: the snapshot
 * rail under the viewer is the one snapshot element of the page (decision 8.208;
 * Correct, Make current and Withdraw are in the Actions menu).
 */
import { useEffect, useMemo, useState } from 'react'
import { History } from 'lucide-react'
import DiceLoader from '@/components/brand/DiceLoader'

import ComponentChangeHistory from '@/components/lineage/ComponentChangeHistory'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { CatalogComponent, ComponentRow } from '@/generated/CatalogModels'
import { primarySnapshot, type CatalogShallowRow } from '@/generated/catalogExtras'
import type { SnapshotSummaryItem } from '@/generated/SnapshotModels'
import { BackendError, backendJson } from '@/lib/backend'
import { lineageEvents, type Layers } from '@/lib/componentDetail'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { parentIdentityIds } from '../componentDetailShared'
import SwimlaneGraph from '../history/SwimlaneGraph'
import { useEvidenceData } from './EvidenceData'
import HistoryList, { type TimelineEvent } from './HistoryList'

type View = 'list' | 'graph'

const LAYER_LABELS: { key: keyof Layers; label: string; help: string }[] = [
  { key: 'lineage', label: 'Lineage', help: 'The components this one was cut from or was cut into' },
  { key: 'states', label: 'Snapshots', help: 'The snapshots and their corrections' },
  { key: 'evidence', label: 'Evidence', help: 'The evidence records' },
]

function useTimeline(identityId: string, reloadKey: number | string) {
  const [events, setEvents] = useState<TimelineEvent[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    backendJson<{ events: TimelineEvent[] }>(`/identities/${encodeURIComponent(identityId)}/timeline`)
      .then((body) => { if (!cancelled) { setEvents(body.events); setError(null) } })
      .catch((err) => {
        if (cancelled) return
        setEvents([])
        setError(err instanceof BackendError ? err.message : 'Could not load the history.')
      })
    return () => { cancelled = true }
  }, [identityId, reloadKey])
  return { events, error }
}

function useParents(parentIds: string[]) {
  const key = parentIds.join('|')
  const [parents, setParents] = useState<{ id: string; catalogNumber?: number | null }[]>([])
  useEffect(() => {
    if (parentIds.length === 0) { setParents([]); return }
    let cancelled = false
    Promise.all(parentIds.map(async (id) => {
      try {
        const row = await backendJson<ComponentRow>(`/identities/${encodeURIComponent(id)}?expand=shallow`)
        return { id, catalogNumber: row.catalog_number }
      } catch {
        return { id, catalogNumber: null }
      }
    })).then((rows) => { if (!cancelled) setParents(rows) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return parents
}

function RawDataDialog({ catalog, open, onOpenChange }: {
  catalog: CatalogComponent
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const snapshot = primarySnapshot(catalog)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Raw JSON and descriptors</DialogTitle>
          <DialogDescription>The passport as the backend serves it, and the descriptors of this snapshot.</DialogDescription>
        </DialogHeader>
        <h4 className="text-sm font-medium">Descriptors</h4>
        <pre className="max-h-56 overflow-auto rounded-md border border-border bg-muted/40 p-3 text-xs">
          <code>{snapshot.descriptors ? JSON.stringify(snapshot.descriptors, null, 2) : 'No descriptors.'}</code>
        </pre>
        <h4 className="text-sm font-medium">Component passport</h4>
        <pre className="max-h-72 overflow-auto rounded-md border border-border bg-muted/40 p-3 text-xs">
          <code>{JSON.stringify(catalog, null, 2)}</code>
        </pre>
      </DialogContent>
    </Dialog>
  )
}

export default function ComponentHistoryCard({ catalog, snapshots, childIdentities, activeSnapshotId }: {
  catalog: CatalogComponent
  snapshots: SnapshotSummaryItem[]
  childIdentities: CatalogShallowRow[]
  activeSnapshotId: string
}) {
  const { identity } = catalog
  const identityId = String(identity._id ?? '')
  const desktop = useMediaQuery('(min-width: 1024px)')
  const [chosen, setChosen] = useState<View | null>(null)
  const view: View = chosen ?? (desktop ? 'graph' : 'list')
  const [layers, setLayers] = useState<Layers>({ lineage: true, states: true, evidence: true })
  const [rawOpen, setRawOpen] = useState(false)
  const { reloadKey } = useEvidenceData()
  // an action on the piece (deinstall, exit, re-enter, state) refreshes the
  // identity: the history follows it without a reload of the page
  const stamp = `${reloadKey}:${identity.lastmodified ?? ''}`
  const { events, error } = useTimeline(identityId, stamp)
  const parents = useParents(parentIdentityIds(identity))

  const startedAt = useMemo(
    () => snapshots.map((s) => s.effective_from).filter(Boolean).sort()[0] ?? identity.created ?? null,
    [snapshots, identity.created],
  )
  const lineage = useMemo(() => lineageEvents({
    startedAt,
    parents,
    children: childIdentities.map((row) => ({
      id: String(row._id), catalogNumber: row.catalog_number, at: row.created ?? row.effective_from ?? null,
    })),
  }), [startedAt, parents, childIdentities])
  const versions = Object.fromEntries(snapshots.map((s) => [String(s._id), s.version]))

  return (
    <section aria-label="History" className="rounded-[var(--ds-r-card)] bg-card p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><History className="h-4 w-4" />History</h2>
        <ToggleGroup type="single" variant="outline" size="sm" spacing={0} value={view}
          onValueChange={(next) => next && setChosen(next as View)} aria-label="How to show the history">
          <ToggleGroupItem value="list" className="h-7 px-3 text-xs">List</ToggleGroupItem>
          <ToggleGroupItem value="graph" className="h-7 px-3 text-xs">Graph</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Layers">
        {LAYER_LABELS.map(({ key, label, help }) => {
          return (
            <Button key={key} type="button" size="sm" variant={layers[key] ? 'default' : 'outline'}
              className="h-6 rounded-full px-2.5 text-[11px]" aria-pressed={layers[key]}
              title={help}
              onClick={() => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}>
              {label}
            </Button>
          )
        })}
      </div>

      {view === 'list' ? (
        events === null ? (
          <div className="flex justify-center py-4"><DiceLoader size={48} /></div>
        ) : error ? (
          <p className="text-sm text-destructive" role="alert">{error}</p>
        ) : (
          <HistoryList events={events} lineage={lineage} layers={layers} />
        )
      ) : (
        <SwimlaneGraph
          identityId={identityId}
          catalogNumber={identity.catalog_number}
          layers={layers}
          activeSnapshotId={activeSnapshotId}
          reloadStamp={stamp}
        />
      )}

      <div className="mt-4 space-y-3 border-t border-border pt-3">
        <ComponentChangeHistory identityId={identityId} dataset={identity.dataset} versions={versions} />
        <button type="button" onClick={() => setRawOpen(true)}
          className="text-xs text-link underline underline-offset-2">
          Raw JSON / descriptors
        </button>
      </div>
      {rawOpen && <RawDataDialog catalog={catalog} open onOpenChange={setRawOpen} />}
    </section>
  )
}
