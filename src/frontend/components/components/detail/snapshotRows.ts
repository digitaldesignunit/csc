import type { SnapshotSummaryItem } from '@/generated/SnapshotModels'
import { formatDay } from '@/lib/utils'

export type SnapshotRow = {
  id: string
  version: number
  current: boolean
  viewing: boolean
  status: string
  date: string
}

/** The snapshots, newest first, with what a switcher shows. */
export function snapshotRows(snapshots: SnapshotSummaryItem[], activeSnapshotId: string): SnapshotRow[] {
  return [...snapshots]
    .sort((a, b) => b.version - a.version)
    .map((row) => ({
      id: row._id,
      version: row.version,
      current: row.is_current,
      viewing: row._id === activeSnapshotId,
      status: row.status,
      date: formatDay(row.effective_from, row.effective_from_precision),
    }))
}
