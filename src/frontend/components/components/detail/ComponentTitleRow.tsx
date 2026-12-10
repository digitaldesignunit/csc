'use client'

/**
 * The title row at the top of the left rail (decision 8.208 a): the dataset as a
 * small link above, then the title and, at the right end of the same line,
 * Reserve and a compact Actions button (an icon button with an accessible label)
 * aligned to the title's first line. The title wraps on the left and never
 * pushes the buttons off. Status and identifiers are in the card below; the
 * snapshots are on the rail under the viewer.
 */
import Link from 'next/link'

import type { CatalogComponent } from '@/generated/CatalogModels'
import { primarySnapshot } from '@/generated/catalogExtras'
import type { SnapshotSummaryItem } from '@/generated/SnapshotModels'
import ComponentActionsMenu, { ReserveButton } from './ComponentActionsMenu'
import { snapshotDisplayName } from '../componentDetailShared'

export default function ComponentTitleRow({ catalog, snapshots, versionsKnown }: {
  catalog: CatalogComponent
  snapshots: SnapshotSummaryItem[]
  versionsKnown: boolean
}) {
  const { identity } = catalog
  const snapshot = primarySnapshot(catalog)
  const title = (
    <h1 className="ds-t-h1 min-w-0 flex-1 break-words">
      <span className="ds-muted">#{identity.catalog_number}</span> {snapshotDisplayName(snapshot)}
    </h1>
  )
  return (
    <header className="space-y-1 px-1">
      <p className="ds-t-eyebrow">
        <Link href={`/components?dataset=${encodeURIComponent(identity.dataset)}`}
          className="hover:underline">{identity.dataset}</Link>
      </p>
      <div className="flex items-start gap-3">
        {title}
        <div className="flex h-[var(--ds-lh-h1)] shrink-0 items-center gap-2">
          <ReserveButton catalog={catalog} />
          <ComponentActionsMenu catalog={catalog} snapshots={snapshots} versionsKnown={versionsKnown} />
        </div>
      </div>
    </header>
  )
}
