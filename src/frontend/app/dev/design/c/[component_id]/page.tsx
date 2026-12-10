// app/dev/design/c/[component_id]/page.tsx --- reference route of design C (development only; goes with the merge)
import { notFound } from 'next/navigation'

import ComponentPageView from '@/components/components/detail/ComponentPageView'
import DesignNotice from '@/components/prototype/design/common/DesignNotice'
import { demoSnapshots } from '@/components/prototype/design/common/demoSnapshots'
import type { DesignPageData } from '@/components/prototype/design/common/loadDesignPage'
import { loadDesignPage } from '@/components/prototype/design/common/loadDesignPage'

/** the demo variants of the loaded data (development only) */
function demoData(data: DesignPageData, demos: string[]): DesignPageData {
  let next = data
  if (demos.includes('states')) next = { ...next, snapshots: demoSnapshots(next.snapshots) }
  if (demos.includes('title')) {
    const name = 'Precast load bearing facade element with a very long made-up name 5415_KG03.1_sp_and_an_unbroken_identifier_0123456789abcdef'
    next = {
      ...next,
      catalog: { ...next.catalog, snapshots: next.catalog.snapshots.map((row) => ({ ...row, name })) },
    }
  }
  return next
}

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export default async function DesignCPage({ params, searchParams }: {
  params: Promise<{ component_id: string }>
  searchParams: Promise<{ snapshot?: string; snapshots?: string; layout?: string; demo?: string }>
}) {
  if (process.env.NODE_ENV !== 'development') notFound()
  const { component_id } = await params
  const query = await searchParams
  const result = await loadDesignPage(component_id, query)
  // `?demo=states`: made-up snapshot states for the rail (the dump has none), see demoSnapshots.ts;
  // `?demo=title`: a made-up long title; both may be given, `?demo=states,title`. Display only, nothing is stored.
  const demos = (query.demo ?? '').split(',')
  const data = result.ok ? demoData(result.data, demos) : null
  const keepQuery = demos.filter((name) => name === 'states' || name === 'title').length
    ? `demo=${demos.filter((name) => name === 'states' || name === 'title').join(',')}`
    : ''
  return (
    result.ok
      ? <ComponentPageView {...data!} basePath={`/dev/design/c/${encodeURIComponent(component_id)}`} keepQuery={keepQuery} />
      : <DesignNotice reason={result.reason} href={result.productionHref} />
  )
}
