/**
 * Data of the component page for the dev-only reference route `/dev/design/c/<id>`
 * (server only). It is the happy path of `app/components/[component_id]/page.tsx`,
 * read the same way (compose, snapshots, children); where the production page
 * shows a notice (not public, no access, purged, withdrawn, no current snapshot)
 * this route returns a link to the production page instead. The route stays
 * until the style branch is merged into the 0.6.4.8 branch, then goes.
 */
import { notFound, redirect } from 'next/navigation'

import type { CatalogComponent } from '@/generated/CatalogModels'
import { primarySnapshot, type CatalogShallowRow } from '@/generated/catalogExtras'
import type { SnapshotSummaryItem } from '@/generated/SnapshotModels'
import { isPublished } from '@/components/components/componentDetailShared'
import { isTombstone } from '@/lib/backend'
import { serverBackend } from '@/lib/serverBackend'

export type DesignPageData = {
  catalog: CatalogComponent
  snapshots: SnapshotSummaryItem[]
  versionsKnown: boolean
  childIdentities: CatalogShallowRow[]
  activeSnapshotId: string
  viewingVersion: number
  liveVersion: number | null
  isViewingLive: boolean
  snapshotStatus: string | null
  layoutId?: string
}

export type DesignPageResult =
  | { ok: true; data: DesignPageData }
  | { ok: false; reason: string; productionHref: string }

export async function loadDesignPage(
  componentId: string,
  query: { snapshot?: string; snapshots?: string; layout?: string },
): Promise<DesignPageResult> {
  const requestedSnapshotId = query.snapshot ?? query.snapshots
  const productionHref = `/components/${encodeURIComponent(componentId)}${
    requestedSnapshotId ? `?snapshot=${encodeURIComponent(requestedSnapshotId)}` : ''}`
  const base = `/identities/${encodeURIComponent(componentId)}`
  const composeUrl = requestedSnapshotId
    ? `${base}/compose?${new URLSearchParams({ snapshots: requestedSnapshotId }).toString()}`
    : `${base}/compose`

  const [res, snapshotsRes, childrenRes] = await Promise.all([
    serverBackend(composeUrl),
    serverBackend(`${base}/snapshots`),
    serverBackend(`${base}/children`),
  ])

  if (res.status === 401) return { ok: false, reason: 'This component is not public: sign in to see it.', productionHref }
  if (res.status === 403) return { ok: false, reason: 'You have no access to this component.', productionHref }
  if (res.status === 410) return { ok: false, reason: 'This component was purged.', productionHref }
  if (res.status === 404) notFound()
  if (!res.ok) throw new Error(`Failed to fetch passport ${componentId}: ${res.status} ${await res.text()}`)

  const body = (await res.json()) as unknown
  if (isTombstone(body)) {
    if (body.duplicate_of) redirect(`/dev/design/c/${encodeURIComponent(body.duplicate_of)}`)
    return { ok: false, reason: 'This component was withdrawn.', productionHref }
  }
  const catalog = body as CatalogComponent
  const versionsKnown = snapshotsRes.ok
  const snapshots: SnapshotSummaryItem[] = versionsKnown ? ((await snapshotsRes.json()) as SnapshotSummaryItem[]) : []
  if (!catalog.snapshots?.length) {
    return { ok: false, reason: 'This component has no current snapshot.', productionHref }
  }
  const snapshot = primarySnapshot(catalog)
  let childIdentities: CatalogShallowRow[] = []
  if (childrenRes.ok) {
    const rows = (await childrenRes.json()) as CatalogShallowRow[]
    if (Array.isArray(rows)) childIdentities = rows
  }

  const liveSnapshotId = String(catalog.identity.current_snapshot_id ?? '')
  const activeSnapshotId = String(snapshot._id ?? liveSnapshotId)
  const isViewingLive = !!liveSnapshotId && activeSnapshotId === liveSnapshotId
  const liveVersion = !liveSnapshotId
    ? null
    : snapshots.find((row) => row._id === liveSnapshotId)?.version ??
      (typeof snapshot.version === 'number' && isViewingLive
        ? snapshot.version
        : snapshots.find((row) => row.is_current)?.version ?? 0)
  const viewingVersion =
    typeof snapshot.version === 'number'
      ? snapshot.version
      : snapshots.find((row) => row._id === activeSnapshotId)?.version ?? 0

  return {
    ok: true,
    data: {
      catalog, snapshots, versionsKnown, childIdentities, activeSnapshotId, viewingVersion, liveVersion, isViewingLive,
      snapshotStatus: isPublished(snapshot) ? 'published' : (snapshot.status ?? null),
      layoutId: typeof query.layout === 'string' && query.layout ? query.layout : undefined,
    },
  }
}
