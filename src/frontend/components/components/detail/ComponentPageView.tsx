'use client'

/**
 * The component page (decisions 8.118 and 8.208, design C): a title row with
 * Reserve and the icon-only Actions button, the status and identifiers card,
 * banners only when they apply, the viewer with its controls on the canvas and
 * the snapshot rail under it, then the facts, the properties, the provenance,
 * photos and location, similar components, the evidence records and the
 * History card.
 *
 * One or two columns by the width of the content (a container query at 70rem),
 * not of the viewport: with the sidebar open, 1280 px of screen is one column.
 * Phone order: title, banners, viewer, snapshot rail, status and identifiers,
 * facts, properties, provenance, photos and location, similar components,
 * records, history, descriptors. Two columns: the title, status, facts,
 * properties, provenance and similar components (22 rem) beside the viewer, the
 * snapshot rail, photos and location, the records and the history.
 */
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useSession } from 'next-auth/react'

import type { CatalogComponent } from '@/generated/CatalogModels'
import { primarySnapshot, type CatalogShallowRow } from '@/generated/catalogExtras'
import type { SnapshotSummaryItem } from '@/generated/SnapshotModels'
import RecordRecentComponent from '@/components/layout/RecordRecentComponent'
import { bannersOf, type Banner } from '@/lib/componentDetail'
import { HKS_VISIBLE } from '@/lib/hks'
import { useReportPageView } from '@/lib/pageView'
import { componentViewIsPublic } from '@/lib/sessionExpiry'
import { useDatasetVisibility } from '@/lib/useDatasetVisibility'
import { cn } from '@/lib/utils'
import ComponentViewer from '../ComponentViewer'
import ComponentDetailSnapshotBanner from '../ComponentDetailSnapshotBanner'
import ComponentProvenanceCard from '../ComponentProvenanceCard'
import { geometryFailed, isPublished } from '../componentDetailShared'
import ComponentDescriptorsCard from './ComponentDescriptorsCard'
import ComponentFactsCard from './ComponentFactsCard'
import ComponentHistoryCard from './ComponentHistoryCard'
import ComponentPhotosLocationCard from './ComponentPhotosLocationCard'
import ComponentPropertiesCard from './ComponentPropertiesCard'
import ComponentRecordsCard from './ComponentRecordsCard'
import ComponentSimilarCard from './ComponentSimilarCard'
import ComponentSnapshotRail from './ComponentSnapshotRail'
import ComponentStatusCard from './ComponentStatusCard'
import ComponentTitleRow from './ComponentTitleRow'
import ComponentViewerControls from './ComponentViewerControls'
import { EvidenceDataProvider, useEvidenceData } from './EvidenceData'

const BANNER_TONE: Record<Banner['tone'], string> = {
  info: 'border-link/40 bg-muted text-foreground',
  warn: 'border-warn-foreground/40 bg-warn text-warn-foreground',
  bad: 'border-bad-foreground/40 bg-bad text-bad-foreground',
}

// taller than before: the viewer is the hero of the page
const VIEWER_HEIGHT = 'h-[62dvh] sm:h-[58dvh] lg:h-[72dvh] 2xl:h-[76dvh] min-h-[22rem]'

/** Tells the session monitor whether an anonymous visitor would see all of this page (issue 35). */
function PageViewReporter({ isPublic, snapshotStatus, layoutId, snapshots }: {
  isPublic?: boolean | null
  snapshotStatus?: string | null
  layoutId?: string
  snapshots?: SnapshotSummaryItem[]
}) {
  const { records } = useEvidenceData()
  useReportPageView(componentViewIsPublic({
    isPublic,
    snapshotStatus,
    layoutId,
    snapshots,
    recordStatuses: records?.map((record) => record.status) ?? null,
  }))
  return null
}

export default function ComponentPageView({
  catalog,
  snapshots,
  versionsKnown = true,
  childIdentities,
  activeSnapshotId,
  viewingVersion,
  liveVersion,
  isViewingLive,
  snapshotStatus,
  layoutId,
  basePath,
  keepQuery = '',
}: {
  catalog: CatalogComponent
  snapshots: SnapshotSummaryItem[]
  /** the version rows loaded; without them the page cannot tell whether anything was published */
  versionsKnown?: boolean
  childIdentities: CatalogShallowRow[]
  activeSnapshotId: string
  viewingVersion: number
  /** null: the element has no current version (every version withdrawn, or none published yet) */
  liveVersion: number | null
  isViewingLive: boolean
  snapshotStatus?: string | null
  /** `?layout=<evidence id>` (decision 8.178): a layout record the viewer draws in addition. */
  layoutId?: string
  /** the address of this page, for the links of the snapshot rail (default `/components/<component id>`) */
  basePath?: string
  /** query parts the snapshot links keep, without the leading `?` */
  keepQuery?: string
}) {
  const { data: session } = useSession()
  const router = useRouter()
  const pathname = usePathname()
  const search = useSearchParams()
  // the legend's close button: the address without `layout=`, the version stays
  const clearLayout = () => {
    const next = new URLSearchParams(search?.toString() ?? '')
    next.delete('layout')
    const query = next.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }
  const { identity } = catalog
  const snapshot = primarySnapshot(catalog)
  const identityId = String(identity._id ?? '')
  const visibility = useDatasetVisibility(
    identity.dataset, !!session?.user && identity.is_public === false)
  const resolvedBase = basePath ?? `/components/${encodeURIComponent(identityId)}`
  // links of the snapshot rail: the current snapshot is the bare address, any other is `?snapshot=<id>`
  const hrefFor = ({ id, current }: { id: string; current: boolean }) => {
    const parts = [current ? '' : `snapshot=${encodeURIComponent(id)}`, keepQuery].filter(Boolean)
    return parts.length ? `${resolvedBase}?${parts.join('&')}` : resolvedBase
  }
  const banners = bannersOf({
    identity: identity as never,
    signedIn: !!session?.user,
    geometryFailed: geometryFailed(snapshot),
    datasetVisibility: visibility,
  })

  return (
    <EvidenceDataProvider identityId={identityId}>
      <PageViewReporter isPublic={identity.is_public}
        snapshotStatus={isPublished(snapshot) ? 'published' : snapshot.status} layoutId={layoutId}
        snapshots={snapshots} />
      <RecordRecentComponent
        id={identityId}
        label={`#${identity.catalog_number} ${snapshot.name ?? ''}`.trim()}
      />
      {/* the columns follow the width of this container (the content next to the sidebar), not the viewport */}
      <div className="@container mx-auto w-full max-w-[120rem]">
        <div className="space-y-3 p-3 sm:p-4">
          {banners.map((banner) => (
            <p key={banner.id} role="status"
              className={cn('ds-t-body rounded-[var(--ds-r-ctl)] border px-3 py-2', BANNER_TONE[banner.tone])}>
              {banner.text}
            </p>
          ))}
          {!isViewingLive && (
            <ComponentDetailSnapshotBanner
              identityId={identityId}
              viewingVersion={viewingVersion}
              liveVersion={liveVersion}
              status={snapshotStatus}
            />
          )}

          <div className="grid grid-cols-1 items-start gap-3 @min-[70rem]:grid-cols-[22rem_minmax(0,1fr)] @min-[70rem]:grid-rows-[auto_auto_auto_auto_1fr] @min-[70rem]:gap-4">
            {/* the left rail; on a phone its parts are ordered around the viewer */}
            <div className="contents @min-[70rem]:col-start-1 @min-[70rem]:row-span-5 @min-[70rem]:row-start-1 @min-[70rem]:flex @min-[70rem]:min-w-0 @min-[70rem]:flex-col @min-[70rem]:gap-3">
              <div className="order-0 min-w-0">
                <ComponentTitleRow catalog={catalog} snapshots={snapshots} versionsKnown={versionsKnown} />
              </div>
              <div className="order-3 min-w-0"><ComponentStatusCard catalog={catalog} hrefFor={hrefFor} /></div>
              <div className="order-4 min-w-0"><ComponentFactsCard catalog={catalog} /></div>
              <div className="order-5 min-w-0"><ComponentPropertiesCard catalog={catalog} snapshots={snapshots} /></div>
              <div className="order-6 min-w-0">
                <ComponentProvenanceCard catalog={catalog} childIdentities={childIdentities} snapshots={snapshots} />
              </div>
              {/* in the rail below Provenance in two columns; after Photos and location in one */}
              <div className="order-8 min-w-0 empty:hidden @min-[70rem]:order-7">
                <ComponentSimilarCard identityId={identityId} />
              </div>
              {HKS_VISIBLE && <div className="order-11 min-w-0"><ComponentDescriptorsCard catalog={catalog} /></div>}
            </div>

            <div id="component-viewer"
              className="order-1 -mx-3 min-w-0 scroll-mt-20 sm:mx-0 [&_[data-slot=card]]:max-sm:rounded-none @min-[70rem]:col-start-2 @min-[70rem]:row-start-1">
              <ComponentViewer catalog={catalog} compactDesktop toolbar layoutId={layoutId}
                onClearLayout={clearLayout} heightClass={VIEWER_HEIGHT} controlsPlacement="canvas"
                renderControls={(parts) => <ComponentViewerControls parts={parts} />} />
            </div>
            <div className="order-2 min-w-0 @min-[70rem]:col-start-2 @min-[70rem]:row-start-2">
              <ComponentSnapshotRail snapshots={snapshots} activeSnapshotId={activeSnapshotId}
                viewingVersion={viewingVersion} hrefFor={hrefFor} />
            </div>
            <div className="order-7 min-w-0 @min-[70rem]:col-start-2 @min-[70rem]:row-start-3">
              <ComponentPhotosLocationCard catalog={catalog} />
            </div>
            <div className="order-9 min-w-0 @min-[70rem]:col-start-2 @min-[70rem]:row-start-4">
              <ComponentRecordsCard catalog={catalog} snapshots={snapshots} />
            </div>
            <div className="order-10 min-w-0 @min-[70rem]:col-start-2 @min-[70rem]:row-start-5">
              <ComponentHistoryCard
                catalog={catalog}
                snapshots={snapshots}
                childIdentities={childIdentities}
                activeSnapshotId={activeSnapshotId}
              />
            </div>
          </div>
        </div>
      </div>
    </EvidenceDataProvider>
  )
}
