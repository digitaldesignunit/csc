'use client'

/**
 * The folded properties of a component (spec 4.4): per quantity the range
 * the evidence supports, how many records stand behind it, the source tier
 * that won and the confidence; inherited values name their parents. The
 * records a stronger source outranked are listed on demand ("an archival
 * claim outranked by a core test"), which is not the same as corrected; a
 * property without any says so in muted text.
 */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, ChevronRight, Info } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import type { EvidenceView, PropertiesView } from '@/generated'
import { EVIDENCE_METHOD_LABELS, vocabLabel } from '@/generated/Vocab'
import {
  formatConfidence,
  formatRange,
  formatResult,
  quantityLabel,
  tierLabel,
  type FoldedProperty,
} from '@/lib/evidence/format'
import { loadProperties } from '@/lib/evidence/api'
import { outrankedOf, type Outranked } from '@/lib/evidence/outranked'
import { propertiesEmptyState } from '@/lib/propertiesEmpty'
import { formatDateAtPrecision } from '@/components/components/componentDetailShared'

function PropertyRow({
  quantity,
  property,
  identityId,
  outranked,
  records,
}: {
  quantity: string
  property: FoldedProperty
  identityId: string
  outranked: Outranked
  records: Map<string, EvidenceView>
}) {
  const [open, setOpen] = useState(false)
  const inherited = property.source === 'inherited'
  const direct = !inherited && !!property.evidence_ids && property.evidence_ids.length > 0
  return (
    <li className="space-y-1 rounded-md border border-border p-2.5 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-medium">{quantityLabel(quantity)}</span>
        <span className="font-semibold tabular-nums">{formatRange(property.range, property.unit)}</span>
      </div>
      <p className="text-xs text-muted-foreground">
        {tierLabel(property.source)}
        {!inherited && typeof property.n === 'number' ? `, ${property.n} record${property.n === 1 ? '' : 's'}` : ''}
        {property.confidence != null ? `, confidence ${formatConfidence(property.confidence)}` : ''}
      </p>
      {inherited && property.inherited_from && property.inherited_from.length > 0 && (
        <p className="text-xs text-muted-foreground">
          From{' '}
          {property.inherited_from.map((id, i) => (
            <span key={id}>
              {i > 0 ? ', ' : ''}
              <Link href={`/components/${id}`} className="font-mono underline underline-offset-2">{id.slice(0, 8)}</Link>
            </span>
          ))}
          {' '}(weaker than a direct measurement).
        </p>
      )}
      {direct && outranked.kind === 'loading' && (
        <p className="text-xs text-muted-foreground" aria-hidden="true">...</p>
      )}
      {direct && outranked.kind === 'failed' && (
        <p className="text-xs text-muted-foreground">Could not load the outranked evidence.</p>
      )}
      {direct && outranked.kind === 'none' && (
        <p className="text-xs text-muted-foreground">No outranked evidence</p>
      )}
      {direct && outranked.kind === 'some' && (
        <button type="button" className="inline-flex items-center gap-1 text-xs text-link underline-offset-4 hover:underline"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}>
          {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          Outranked evidence
        </button>
      )}
      {open && direct && outranked.kind === 'some' && (
        <div className="space-y-1 text-xs">
          <p className="text-muted-foreground">
            Not used: a stronger source stands for {quantityLabel(quantity).toLowerCase()}.
          </p>
          <ul className="space-y-0.5">
            {outranked.ids.map((id) => {
              const record = records.get(id)
              return (
                <li key={id}>
                  {record
                    ? `${vocabLabel(EVIDENCE_METHOD_LABELS, record.method)}, ${tierLabel(record.source_tier)}: ${formatResult(record.summary)} (${formatDateAtPrecision(record.observed_at, record.observed_at_precision)})`
                    : <Link href={`/components/${identityId}`} className="font-mono">{id.slice(0, 8)}</Link>}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </li>
  )
}

export default function PropertiesCard({
  identityId,
  properties,
  versionProperties,
  versionLabel,
  records,
  headless = false,
  conditionDerived = null,
  addEvidenceHref = null,
}: {
  /** the page's own card carries the title (8.118): leave out the heading */
  headless?: boolean
  /** where "add evidence" leads, for a user who may add evidence: shown in the empty state only */
  addEvidenceHref?: string | null
  /** the grade shown as a chip when no folded grade stands behind it (7.9) */
  conditionDerived?: { grade: number; label: string } | null
  identityId: string
  /** identity.properties of the passport */
  properties: Record<string, unknown> | null | undefined
  /** properties of the version on screen (snapshot-scoped quantities) */
  versionProperties: Record<string, unknown> | null | undefined
  versionLabel: string
  records: EvidenceView[]
}) {
  const [view, setView] = useState<PropertiesView | 'failed' | null>(null)
  const byId = new Map(records.map((r) => [r._id, r]))
  // the page brings the properties without the outranked records: ask for them
  // only when a quantity of the component has records of its own
  const hasDirect = Object.values((properties ?? {}) as Record<string, FoldedProperty>)
    .some((property) => property.source !== 'inherited' && (property.evidence_ids?.length ?? 0) > 0)
  useEffect(() => {
    if (!hasDirect) return
    let current = true
    loadProperties(identityId)
      .then((loaded) => { if (current) setView(loaded) })
      .catch(() => { if (current) setView('failed') })
    return () => { current = false }
  }, [identityId, properties, hasDirect])
  // the condition grade first, then the quantities of the piece, then those of this version
  const versionEntries = Object.entries((versionProperties ?? {}) as Record<string, FoldedProperty>)
  const blocks: { title: string; entries: [string, FoldedProperty][]; outrankedFor: boolean }[] = [
    { title: 'Condition', entries: versionEntries.filter(([quantity]) => quantity === 'condition_grade'), outrankedFor: false },
    { title: 'The component', entries: Object.entries((properties ?? {}) as Record<string, FoldedProperty>), outrankedFor: true },
    { title: versionLabel, entries: versionEntries.filter(([quantity]) => quantity !== 'condition_grade'), outrankedFor: false },
  ].filter((block) => block.entries.length > 0)
  const derived = blocks.some((block) => block.title === 'Condition') ? null : conditionDerived
  const empty = propertiesEmptyState(blocks.length > 0 || !!derived, addEvidenceHref)

  return (
    <section aria-label="Properties" className="space-y-3">
      {!headless && (
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold">Properties from the evidence</h3>
        </div>
      )}
      {derived && (
        <div className="space-y-1.5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Condition</h4>
          <ul className="grid gap-2 sm:grid-cols-2">
            <li className="space-y-1 rounded-md border border-border p-2.5 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-medium">Condition grade</span>
                <span className="font-semibold tabular-nums">{derived.label}</span>
              </div>
              <p className="text-xs text-muted-foreground">3 minus the worst finding of the inspections</p>
            </li>
          </ul>
        </div>
      )}
      {empty.kind === 'plain' && (
        <p className="text-sm text-muted-foreground">
          No published evidence yet: nothing is known about this component beyond what its record says.
        </p>
      )}
      {empty.kind === 'link' && (
        <p className="text-sm text-muted-foreground">
          No properties yet:{' '}
          <Link href={empty.href} className="underline underline-offset-2 hover:text-foreground">add evidence</Link>
        </p>
      )}
      {blocks.map((block) => (
        <div key={block.title} className="space-y-1.5">
          <div className="flex items-center gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{block.title}</h4>
            {!block.outrankedFor && block.title !== 'Condition' && <Badge variant="outline" className="text-[10px]">this snapshot</Badge>}
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {block.entries.map(([quantity, property]) => (
              <PropertyRow
                key={quantity}
                quantity={quantity}
                property={property}
                identityId={identityId}
                outranked={block.outrankedFor
                  ? outrankedOf(quantity, view)
                  // a condition grade has one kind of source only: nothing can outrank it
                  : { kind: quantity === 'condition_grade' ? 'none' : 'unknown' }}
                records={byId}
              />
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
