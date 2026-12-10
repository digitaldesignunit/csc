/**
 * Demo states for the snapshot rail of design C (`?demo=states`, development
 * only). The dump has no component with more than three snapshots, and none
 * with a pending, withdrawn, corrected or geometry-failed snapshot, so the rail
 * is shown with six made-up rows built on the real ones. Display only: the ids
 * are invented, no record is created, and following a made-up marker finds no
 * snapshot.
 */
import type { SnapshotSummaryItem } from '@/generated/SnapshotModels'

export function demoSnapshots(real: SnapshotSummaryItem[]): SnapshotSummaryItem[] {
  if (real.length === 0) return real
  const sorted = [...real].sort((a, b) => a.version - b.version)
  const base = sorted[sorted.length - 1]
  const last = base.version
  const day = 24 * 3600 * 1000
  const at = (n: number) => new Date(new Date(base.effective_from).getTime() + n * 30 * day).toISOString()
  const make = (n: number, patch: Partial<SnapshotSummaryItem>): SnapshotSummaryItem => ({
    ...base,
    _id: `demo-${n}`,
    version: last + n,
    is_current: false,
    status: 'published',
    superseded_by: null,
    geometry_failed: false,
    effective_from: at(n),
    created: at(n),
    lastmodified: at(n),
    ...patch,
  })
  // the real rows stay; the oldest real one is shown as corrected by the next
  const kept = sorted.map((row, index) => (index === 0 && sorted.length > 1 ? { ...row, superseded_by: sorted[1]._id } : row))
  return [
    ...kept,
    make(1, { status: 'withdrawn' }),
    make(2, { geometry_failed: true }),
    make(3, { status: 'pending' }),
    make(4, {}),
  ]
}
