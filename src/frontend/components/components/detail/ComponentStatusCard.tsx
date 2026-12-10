'use client'

/**
 * The status and identifiers card (decision 8.208 b), kept small: one row of
 * status pills (teal is for read-only information only), then one row per identifier:
 * label, the first characters in mono, a copy icon, a "?" with the one-line
 * explanation and, where there is more to do, a small menu (Copy as Grasshopper
 * panel, Open). Detail lives behind the "?" and the menu, not in the card.
 */
import { useState } from 'react'
import Link from 'next/link'
import { Check, Copy, MoreHorizontal } from 'lucide-react'
import { toast } from 'sonner'

import type { CatalogComponent } from '@/generated/CatalogModels'
import { primarySnapshot } from '@/generated/catalogExtras'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import Help from '@/components/ui/help'
import type { IdKind } from '@/lib/ids'
import { cn, generateGrasshopperPanelXML } from '@/lib/utils'
import { CHIP_TONE } from '@/components/common/ChipView'
import { statusParts } from './statusParts'

const SHORT = 8

function shorten(value: string): string {
  return value.length > SHORT ? `${value.slice(0, SHORT)}...` : value
}

async function copy(text: string, doneMessage: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(doneMessage)
    return true
  } catch {
    toast.error('Could not copy to the clipboard')
    return false
  }
}

function CopyIcon({ text, what }: { text: string; what: string }) {
  const [done, setDone] = useState(false)
  return (
    <Button type="button" variant="ghost" size="icon" aria-label={`Copy ${what}`} title={`Copy ${what}`}
      className="size-8 shrink-0 max-sm:size-11"
      onClick={async () => {
        if (await copy(text, `${what[0].toUpperCase()}${what.slice(1)} copied`)) {
          setDone(true)
          window.setTimeout(() => setDone(false), 1500)
        }
      }}>
      {done ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
    </Button>
  )
}

type MenuAction = { key: string; label: string; onSelect?: () => void; href?: string }

function RowMenu({ what, actions }: { what: string; actions: MenuAction[] }) {
  if (actions.length === 0) return <span className="size-8 shrink-0 max-sm:size-11" aria-hidden />
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={`More for the ${what}`} title="More"
          className="size-8 shrink-0 max-sm:size-11">
          <MoreHorizontal className="h-4 w-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.map((action) => action.href ? (
          <DropdownMenuItem key={action.key} asChild className="ds-t-body">
            <Link href={action.href}>{action.label}</Link>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem key={action.key} className="ds-t-body" onSelect={action.onSelect}>{action.label}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export default function ComponentStatusCard({ catalog, hrefFor }: {
  catalog: CatalogComponent
  hrefFor: (row: { id: string; current: boolean }) => string
}) {
  const parts = statusParts(catalog)
  const { identity } = catalog
  const snapshot = primarySnapshot(catalog)
  const componentId = String(identity._id ?? '')
  const snapshotId = String(snapshot._id ?? '')
  const version = typeof snapshot.version === 'number' ? snapshot.version : null

  const rows: {
    key: string; label: string; shown: string; full: string; what: string; help: string; actions: MenuAction[]
  }[] = [
    {
      key: 'catalog-number', label: 'Number', shown: `#${identity.catalog_number}`, full: String(identity.catalog_number),
      what: 'catalog number', actions: [],
      help: 'The short running number of this component in the catalog, for talking about it.',
    },
    {
      key: 'component-id', label: 'Component', shown: shorten(componentId), full: componentId, what: 'component id',
      help: `The stable id of the component, the same in every snapshot. Use it in Grasshopper and the API. Full id: ${componentId}`,
      actions: [{
        key: 'panel', label: 'Copy as Grasshopper panel',
        onSelect: () => { void copy(generateGrasshopperPanelXML('ComponentID' satisfies IdKind, componentId), 'Copied as a Grasshopper panel') },
      }],
    },
  ]
  if (snapshotId) {
    rows.push({
      key: 'snapshot-id', label: version !== null ? `Snapshot v${version}` : 'Snapshot', shown: shorten(snapshotId), full: snapshotId,
      what: 'snapshot id',
      help: `Names this one snapshot of the component. A correction creates a snapshot with a new id. Full id: ${snapshotId}`,
      actions: [
        {
          key: 'panel', label: 'Copy as Grasshopper panel',
          onSelect: () => { void copy(generateGrasshopperPanelXML('SnapshotID' satisfies IdKind, snapshotId), 'Copied as a Grasshopper panel') },
        },
        { key: 'open', label: 'Open this snapshot', href: hrefFor({ id: snapshotId, current: false }) },
      ],
    })
  }

  return (
    <Card className="gap-2 p-3" role="region" aria-labelledby="identity-card-title">
      <h2 id="identity-card-title" className="ds-t-small px-1 font-semibold">Status and identifiers</h2>
      <div className="flex items-start gap-1 px-1">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {parts.map((part) => {
            const text = part.key === 'condition' ? `Condition: ${part.value}` : part.value
            const chip = cn('ds-t-caption inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold', CHIP_TONE[part.tone])
            return part.href ? (
              <Link key={part.key} href={part.href} title={part.title} className={cn(chip, 'hover:underline underline-offset-2')}>{text}</Link>
            ) : (
              <span key={part.key} className={chip}>{text}</span>
            )
          })}
        </div>
        <Help label="Status" text="Publishing status, circulation of the component and its condition grade. A chip links to the definitions." />
      </div>
      <dl className="divide-y divide-[var(--ds-border)] border-t border-[var(--ds-border)]">
        {rows.map((row) => (
          <div key={row.key} className="flex items-center gap-1 py-0.5 pl-1">
            <dt className="ds-t-small ds-muted w-[5.5rem] shrink-0">{row.label}</dt>
            <dd className="flex min-w-0 flex-1 items-center gap-0.5">
              <span className="ds-t-mono min-w-0 flex-1 truncate" title={row.full}>{row.shown}</span>
              <CopyIcon text={row.full} what={row.what} />
              <Help label={row.label === 'Number' ? 'Catalog number' : row.what[0].toUpperCase() + row.what.slice(1)} text={row.help} />
              <RowMenu what={row.what} actions={row.actions} />
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}
