'use client'

import { Clock } from 'lucide-react'
import Link from 'next/link'

import IdChip from '@/components/common/IdChip'
import { Badge } from '@/components/ui/badge'
import type { SnapshotSummaryItem } from '@/generated/SnapshotModels'
import { formatDay } from '@/lib/componentDetail'
import { formatTimestamp } from '@/lib/utils'

/**
 * The snapshot rows (v1 ... vN with their state, date and snapshot id), shown in
 * the Details disclosure of the snapshot rail. Read-only: Correct, Make current
 * and Withdraw are in the Actions menu.
 */
export default function ComponentSnapshotRows({ snapshots, activeSnapshotId, hrefFor }: {
  snapshots: SnapshotSummaryItem[]
  activeSnapshotId: string
  hrefFor: (row: SnapshotSummaryItem) => string
}) {
  if (snapshots.length === 0) return null
  const pending = snapshots.some((row) => row.status === 'pending' && !row.is_current)
  return (
    <div className="space-y-1.5">
      {pending && (
        <p className="rounded-md border border-warn-foreground/40 bg-warn px-2 py-1 text-xs text-warn-foreground" role="status">
          A newer snapshot is awaiting moderation; the current one stays until it is published.
        </p>
      )}
      <ul className="space-y-1">
        {snapshots.map((row) => {
          const active = row._id === activeSnapshotId
          const href = hrefFor(row)
          const stamps = [`created ${formatTimestamp(row.created)}`, `changed ${formatTimestamp(row.lastmodified)}`].join('; ')
          return (
            <li key={row._id} className="flex items-start gap-1.5">
              <Link href={href} title={stamps}
                className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md border px-2 py-1 text-xs transition-colors ${
                  active ? 'border-primary bg-primary/5 ring-1 ring-primary/30' : 'border-border bg-muted/20 hover:bg-muted/40'}`}>
                <span className="font-medium">v{row.version}</span>
                {row.is_current && <Badge variant="default" className="text-[10px]">Current</Badge>}
                {active && !row.is_current && <Badge variant="outline" className="text-[10px]">Viewing</Badge>}
                <Badge variant={row.status === 'published' ? 'secondary' : 'outline'} className="text-[10px]">{row.status}</Badge>
                {row.superseded_by && <Badge variant="outline" className="text-[10px]">Corrected</Badge>}
                {row.geometry_failed && (
                  <Badge variant="outline" className="border-bad-foreground/50 text-[10px] text-bad-foreground"
                    title="The geometry of this snapshot could not be processed">Geometry not processed</Badge>
                )}
                <span className="ml-auto flex items-center gap-1 text-muted-foreground" title="When this snapshot starts">
                  <Clock className="h-3 w-3 shrink-0" />since {formatDay(row.effective_from, row.effective_from_precision)}
                </span>
                {row.added_by_username && (
                  <span className="basis-full text-muted-foreground">added by {row.added_by_username}</span>
                )}
              </Link>
              <IdChip id={String(row._id)} kind="SnapshotID" className="mt-0.5 shrink-0" />
            </li>
          )
        })}
      </ul>
    </div>
  )
}
