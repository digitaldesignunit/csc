'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { ExternalLink, GitFork, Pencil } from 'lucide-react'

import type { Actor, CatalogComponent, ComponentRow } from '@/generated/CatalogModels'
import {
  CONNECTION_TYPE_LABELS,
  CONSTRUCTION_METHOD_LABELS,
  DGNB_CLASS_LABELS,
  ORIGIN_KIND_LABELS,
  vocabLabel,
} from '@/generated/Vocab'
import type { CatalogShallowRow } from '@/generated/catalogExtras'
import InheritedMark from '@/components/lineage/InheritedMark'
import ProvenanceEditDialog from '@/components/lineage/ProvenanceEditDialog'
import { everPublished } from '@/lib/everPublished'
import { useMe } from '@/lib/me'
import ComponentLineageIdentityBadges from './ComponentLineageIdentityBadges'
import {
  exitSummary,
  formatDateAtPrecision,
  isOutOfCirculation,
  isNonEmptyString,
  parentIdentityIds,
} from './componentDetailShared'

/**
 * A value longer than this many characters is shown as plain text instead of a
 * chip (decision 8.208 f): the short ones stay information pills.
 */
const PLAIN_VALUES_ABOVE = 24
const PlainAboveContext = createContext<number | null>(null)

function textOf(node: ReactNode): string | null {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node) && node.every((part) => typeof part === 'string' || typeof part === 'number')) return node.join('')
  return null
}

const PLAIN_VALUE = 'block max-w-full whitespace-normal break-words text-right text-xs font-medium text-foreground'

function MetadataRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-border/60 py-1.5 last:border-0">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <div className="min-w-0 text-right text-xs font-medium text-foreground">{children}</div>
    </div>
  )
}

function ValueChip({
  children,
  className = '',
  title,
}: {
  children: ReactNode
  className?: string
  title?: string
}) {
  const plainAbove = useContext(PlainAboveContext)
  const text = textOf(children)
  if (plainAbove !== null && text !== null && text.length > plainAbove) {
    return <span title={title} className={PLAIN_VALUE}>{children}</span>
  }
  return (
    <span
      title={title}
      className={`inline-block max-w-full truncate rounded-md bg-info px-2 py-0.5 text-xs font-semibold text-info-foreground ${className}`}
    >
      {children}
    </span>
  )
}

/** An actor as one line: "name, organization". The server drops the name
 * for visitors who are not signed in (8.101), so they see the organization
 * only; an actor with neither is not shown. */
function actorText(actor: Actor): string {
  return [actor.name, actor.organization].filter(Boolean).join(', ')
}

function ActorChip({ actor }: { actor: Actor }) {
  const text = actorText(actor)
  const plainAbove = useContext(PlainAboveContext)
  if (actor.url && plainAbove !== null && text.length > plainAbove) {
    return (
      <a href={actor.url} target="_blank" rel="noopener noreferrer" title={actor.url}
        className={`${PLAIN_VALUE} inline-flex items-center justify-end gap-1 underline-offset-2 hover:underline`}>
        <span className="whitespace-normal break-words">{text}</span>
        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
      </a>
    )
  }
  if (!actor.url) return <ValueChip className="whitespace-normal break-words">{text}</ValueChip>
  return (
    <a
      href={actor.url}
      target="_blank"
      rel="noopener noreferrer"
      title={actor.url}
      className="inline-flex max-w-full items-center gap-1 rounded-md bg-info px-2 py-0.5 text-left text-xs font-semibold text-info-foreground underline-offset-2 hover:underline"
    >
      <span className="whitespace-normal break-words">{text}</span>
      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
    </a>
  )
}

type LineageStatus = 'active' | 'exited'

const formatDate = formatDateAtPrecision

type ComponentProvenanceCardProps = {
  catalog: CatalogComponent
  childIdentities?: CatalogShallowRow[]
  /** the version rows: published once is not the same as a current version (8.193) */
  snapshots?: readonly { status?: string | null }[]
}

export default function ComponentProvenanceCard({
  catalog,
  childIdentities = [],
  snapshots,
}: ComponentProvenanceCardProps) {
  const { identity } = catalog
  const parentIds = parentIdentityIds(identity)
  const origin = identity.origin
  const actors = (origin?.performed_by ?? []).filter((actor) => actorText(actor) !== '')
  const { me, moderates } = useMe()
  const [editOpen, setEditOpen] = useState(false)
  // moderator(D); the creator while nothing was ever published (8.9, 8.193) --- the backend decides
  const canEdit = !!me && (moderates(identity.dataset)
    || (!everPublished({ currentSnapshotId: identity.current_snapshot_id, versions: snapshots })
      && me._id === identity.created_by_user_id))
  const [parentStatuses, setParentStatuses] = useState<Record<string, LineageStatus>>({})

  const childBadges = childIdentities.flatMap((row) => {
    const id = String(row._id ?? '').trim()
    if (!id) {
      return []
    }
    return [
      {
        id,
        status: isOutOfCirculation(row) ? ('exited' as const) : ('active' as const),
      },
    ]
  })

  // the effect depends on the ids, not on the array that holds them this render
  const parentKey = parentIds.join('|')
  useEffect(() => {
    const ids = parentKey ? parentKey.split('|') : []
    if (ids.length === 0) {
      setParentStatuses({})
      return
    }

    let cancelled = false
    const resolveParentStatuses = async () => {
      const entries = await Promise.all(
        ids.map(async (parentId) => {
          try {
            const res = await fetch(
              `/api/backend/identities/${encodeURIComponent(parentId)}?expand=shallow`,
              { credentials: 'include', cache: 'no-store' },
            )
            if (!res.ok) {
              return null
            }
            const row = (await res.json()) as ComponentRow
            return [
              parentId,
              isOutOfCirculation(row) ? 'exited' : 'active',
            ] as const
          } catch (error) {
            console.error('Failed to resolve parent component status:', error)
            return null
          }
        }),
      )
      if (cancelled) {
        return
      }
      const next: Record<string, LineageStatus> = {}
      for (const entry of entries) {
        if (entry) {
          next[entry[0]] = entry[1]
        }
      }
      setParentStatuses(next)
    }

    resolveParentStatuses()
    return () => {
      cancelled = true
    }
  }, [parentKey])

  return (
    <PlainAboveContext.Provider value={PLAIN_VALUES_ABOVE}>
      <section aria-label="Provenance" className="rounded-[var(--ds-r-card)] bg-card p-3">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <GitFork className="h-4 w-4" />
            Provenance
          </h2>
          {canEdit && (
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              aria-label="Edit provenance"
              title="Edit provenance"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <MetadataRow label="Manufactured">
          {isNonEmptyString(identity.manufactured_at) ? (
            <ValueChip>
              {formatDate(identity.manufactured_at, identity.manufactured_precision)}
            </ValueChip>
          ) : (
            <span className="rounded-md bg-muted/30 px-2 py-0.5 text-xs italic text-muted-foreground">
              Unknown
            </span>
          )}
          <InheritedMark identity={identity} unit="manufactured_at" />
        </MetadataRow>
        {isNonEmptyString(identity.manufacturer) && (
          <MetadataRow label="Manufacturer">
            <ValueChip>{identity.manufacturer}</ValueChip>
            <InheritedMark identity={identity} unit="manufacturer" />
          </MetadataRow>
        )}
        {identity.material_separability && (
          <MetadataRow label="Material separability">
            <ValueChip title={identity.material_separability.note ?? undefined}>
              {vocabLabel(DGNB_CLASS_LABELS, identity.material_separability.class)}
            </ValueChip>
            <InheritedMark identity={identity} unit="material_separability" />
          </MetadataRow>
        )}
        {isNonEmptyString(identity.connection_features) && (
          <MetadataRow label="Connection features">
            <ValueChip className="max-w-[12rem] whitespace-normal break-words">
              {identity.connection_features}
            </ValueChip>
          </MetadataRow>
        )}
        <MetadataRow label="Origin">
          <ValueChip>
            {origin?.planned
              ? `In place (${origin.kind === 'demolition' ? 'demolition' : 'deinstallation'} planned)`
              : vocabLabel(ORIGIN_KIND_LABELS, origin?.kind ?? 'unknown')}
          </ValueChip>
          <InheritedMark identity={identity} unit="origin" />
        </MetadataRow>
        {isNonEmptyString(origin?.at) && (
          <MetadataRow label={origin?.planned ? 'Planned for' : 'Left previous context'}>
            <ValueChip>{formatDate(String(origin?.at), origin?.at_precision)}</ValueChip>
          </MetadataRow>
        )}
        {(origin?.place?.name || origin?.place?.address) && (
          <MetadataRow label="Place">
            <ValueChip className="max-w-[12rem] whitespace-normal break-words">
              {[origin?.place?.name, origin?.place?.address]
                .filter(Boolean)
                .join(', ')}
            </ValueChip>
          </MetadataRow>
        )}
        {origin?.construction_work && (
          <MetadataRow label="Construction work">
            <ValueChip className="max-w-[12rem] whitespace-normal break-words">
              {[
                origin.construction_work.name,
                origin.construction_work.year_built ? `built ${origin.construction_work.year_built}` : null,
                origin.construction_work.construction_method
                  ? vocabLabel(CONSTRUCTION_METHOD_LABELS, origin.construction_work.construction_method).toLowerCase()
                  : null,
              ].filter(Boolean).join(', ')}
            </ValueChip>
          </MetadataRow>
        )}
        {isNonEmptyString(origin?.position_in_work) && (
          <MetadataRow label="Position in the works">
            <ValueChip className="max-w-[12rem] whitespace-normal break-words">
              {origin?.position_in_work}
            </ValueChip>
          </MetadataRow>
        )}
        {(origin?.connection_types ?? []).length > 0 && (
          <MetadataRow label="Connections">
            <ValueChip className="max-w-[12rem] whitespace-normal break-words">
              {(origin?.connection_types ?? [])
                .map((c) => vocabLabel(CONNECTION_TYPE_LABELS, c))
                .join(', ')}
            </ValueChip>
          </MetadataRow>
        )}
        {origin?.detachability && (
          <MetadataRow label="Detachability">
            <ValueChip title={origin.detachability.note ?? undefined}>
              {vocabLabel(DGNB_CLASS_LABELS, origin.detachability.class)}
            </ValueChip>
          </MetadataRow>
        )}
        {actors.length > 0 && (
          <MetadataRow label="By">
            <div className="flex max-w-[16rem] flex-wrap justify-end gap-1">
              {actors.map((actor, index) => <ActorChip key={index} actor={actor} />)}
            </div>
          </MetadataRow>
        )}
        {(isNonEmptyString(origin?.method) || isNonEmptyString(origin?.notes)) && (
          <div className="space-y-0.5 border-b border-border/60 py-1.5 text-xs text-muted-foreground">
            {isNonEmptyString(origin?.method) && (
              <p className="line-clamp-3" title={origin?.method ?? undefined}>{origin?.method}</p>
            )}
            {isNonEmptyString(origin?.notes) && (
              <p className="line-clamp-3 whitespace-pre-line" title={origin?.notes ?? undefined}>{origin?.notes}</p>
            )}
          </div>
        )}
        {(identity.past_cycles ?? []).length > 0 && (
          <MetadataRow label="Earlier cycles">
            <ul className="space-y-0.5">
              {(identity.past_cycles ?? []).map((cycle, index) => (
                <li key={index}>
                  <ValueChip className="max-w-[12rem] whitespace-normal break-words">
                    {vocabLabel(ORIGIN_KIND_LABELS, cycle.origin?.kind ?? 'unknown')}
                    {' --> '}
                    {exitSummary(cycle.exit)}
                  </ValueChip>
                </li>
              ))}
            </ul>
          </MetadataRow>
        )}
        <MetadataRow label="Parent">
          <ComponentLineageIdentityBadges
            kind="parent"
            identities={parentIds.map((id) => ({
              id,
              status: parentStatuses[id] ?? null,
            }))}
          />
        </MetadataRow>
        <MetadataRow label="Children">
          <ComponentLineageIdentityBadges kind="child" identities={childBadges} />
        </MetadataRow>
      </section>

      {canEdit && (
        <ProvenanceEditDialog identity={identity} open={editOpen} onOpenChange={setEditOpen} />
      )}
    </PlainAboveContext.Provider>
  )
}
