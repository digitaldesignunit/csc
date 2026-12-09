// app/components/[component_id]/page.tsx
import ComponentPageView from '@/components/components/detail/ComponentPageView'
import type { CatalogComponent } from '@/generated/CatalogModels'
import { primarySnapshot, type CatalogShallowRow } from '@/generated/catalogExtras'
import type { SnapshotSummaryItem } from '@/generated/SnapshotModels'
import { isPublished } from '@/components/components/componentDetailShared'
import ComponentAccessNotice from '@/components/components/ComponentAccessNotice'
import ForgetRecentComponent from '@/components/layout/ForgetRecentComponent'
import ComponentSnapshotVersionList from '@/components/components/ComponentSnapshotVersionList'
import { isTombstone } from '@/lib/backend'
import { newestVersionRow } from '@/lib/newestVersion'
import { serverBackend } from '@/lib/serverBackend'
import { redirect, notFound } from 'next/navigation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type PageParams = { component_id: string }
type PageSearchParams = { snapshot?: string; snapshots?: string; layout?: string }

export default async function ComponentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<PageParams>
  searchParams: Promise<PageSearchParams>
}) {
  const { component_id } = await params
  // `?snapshot=<id>` opens that version; `?snapshots=<id>` is the older spelling of the same
  const query = await searchParams
  const requestedSnapshotId = query.snapshot ?? query.snapshots

  const passportUrl = requestedSnapshotId
    ? `/identities/${encodeURIComponent(component_id)}/compose?${new URLSearchParams({ snapshots: requestedSnapshotId }).toString()}`
    : `/identities/${encodeURIComponent(component_id)}/compose`

  const [passportRes, snapshotsRes, childrenRes] = await Promise.all([
    serverBackend(passportUrl),
    serverBackend(`/identities/${encodeURIComponent(component_id)}/snapshots`),
    serverBackend(`/identities/${encodeURIComponent(component_id)}/children`),
  ])

  const res = passportRes

  // a piece the viewer cannot see is explained, not hidden (8.11, 8.17)
  if (res.status === 401) {
    const callback = requestedSnapshotId
      ? `/components/${component_id}?${new URLSearchParams({
        snapshot: requestedSnapshotId,
        ...(query.layout ? { layout: query.layout } : {}),
      })}`
      : `/components/${component_id}`
    return <ComponentAccessNotice kind="not-public" callbackUrl={callback} />
  }
  if (res.status === 403) {
    return <ComponentAccessNotice kind="no-access" />
  }
  if (res.status === 410) {
    return (
      <>
        <ForgetRecentComponent id={component_id} />
        <ComponentAccessNotice kind="purged" />
      </>
    )
  }
  if (res.status === 404) {
    notFound()
  }
  if (!res.ok) {
    const body = await res.text()
    throw new Error(
      `Failed to fetch passport ${component_id}: ${res.status} ${body}`,
    )
  }

  const body = (await res.json()) as unknown
  if (isTombstone(body)) {
    if (body.duplicate_of) {
      redirect(`/components/${encodeURIComponent(body.duplicate_of)}`)
    }
    return (
      <ComponentAccessNotice
        kind="withdrawn"
        withdrawnAt={body.withdrawn_at}
        catalogNumber={body.catalog_number}
      />
    )
  }
  let catalog = body as CatalogComponent
  const versionsKnown = snapshotsRes.ok
  const snapshots: SnapshotSummaryItem[] = versionsKnown ? ((await snapshotsRes.json()) as SnapshotSummaryItem[]) : []
  // no current version: every version withdrawn, or none published yet. The page is then built on the
  // newest version, with a banner, so that the controls of the element are there (8.193, reviewer F1);
  // a caller who may not read that version (an outsider with bare rows) keeps the notice
  if (!catalog.snapshots?.length) {
    const newest = newestVersionRow(snapshots)
    const again = newest
      ? await serverBackend(
        `/identities/${encodeURIComponent(component_id)}/compose?${new URLSearchParams({ snapshots: newest._id })}`)
      : null
    const shown = again?.ok ? ((await again.json()) as unknown) : null
    if (shown && !isTombstone(shown) && (shown as CatalogComponent).snapshots?.length) {
      catalog = shown as CatalogComponent
    } else {
      return (
        <>
          <ComponentAccessNotice
            kind="no-current-state"
            catalogNumber={catalog.identity.catalog_number}
          />
          {snapshots.length > 0 && (
            <div className="container mx-auto max-w-2xl p-4 sm:p-6">
              <ComponentSnapshotVersionList
                identityId={component_id}
                snapshots={snapshots}
                activeSnapshotId=""
                liveSnapshotId=""
                dataset={catalog.identity.dataset}
                hasOpenSnapshot={catalog.identity.has_open_snapshot === true}
                identityWithdrawn={!!catalog.identity.withdrawn}
              />
            </div>
          )}
        </>
      )
    }
  }
  const snapshot = primarySnapshot(catalog)
  let childIdentities: CatalogShallowRow[] = []
  if (childrenRes.ok) {
    const body = (await childrenRes.json()) as CatalogShallowRow[]
    if (Array.isArray(body)) {
      childIdentities = body
    }
  }

  const liveSnapshotId = String(catalog.identity.current_snapshot_id ?? '')
  const activeSnapshotId = String(snapshot._id ?? liveSnapshotId)
  // no current version, however the version was opened (default or ?snapshots=): nothing to go back to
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

  return (
    <ComponentPageView
      catalog={catalog}
      snapshots={snapshots}
      versionsKnown={versionsKnown}
      childIdentities={childIdentities}
      activeSnapshotId={activeSnapshotId}
      viewingVersion={viewingVersion}
      liveVersion={liveVersion}
      isViewingLive={isViewingLive}
      snapshotStatus={isPublished(snapshot) ? 'published' : snapshot.status}
      layoutId={typeof query.layout === 'string' && query.layout ? query.layout : undefined}
    />
  )
}
