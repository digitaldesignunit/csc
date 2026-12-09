import { notFound, redirect } from 'next/navigation'

import ComponentAccessNotice from '@/components/components/ComponentAccessNotice'
import UnknownTag from '@/components/snapshot/UnknownTag'
import type { DatasetView } from '@/generated/AccessModels'
import { uuidFromScan } from '@/lib/scanIds'
import { snapshotComponentPath } from '@/lib/snapshotIdRedirect'
import { hasServerSession, serverBackend } from '@/lib/serverBackend'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * The permanent identifier route (spec section 7.5): `/id/{uuid}` never
 * moves. It leads to the component page, which shows the piece, its
 * tombstone, or the duplicate's canonical piece; a purged piece answers with
 * the 410 page. A snapshot id the caller may see leads to the component page
 * of that snapshot (decision 8.201). An id nothing has is
 * a 404 --- except for a signed-in caller who contributes to some dataset:
 * they get "this tag is not in the catalog yet" with the two ways to
 * record it (decision 8.87). Nobody else learns anything beyond the 404.
 */
export default async function IdPage({ params }: { params: Promise<{ uuid: string }> }) {
  const { uuid } = await params
  const id = uuidFromScan(uuid)
  if (!id) notFound()

  const found = await serverBackend(`/identities/${encodeURIComponent(id)}?expand=none`)
  // purged: the 410 page of spec 7.5, not a redirect to a page that says the same later
  if (found.status === 410) return <ComponentAccessNotice kind="purged" />
  if (found.status !== 404) redirect(`/components/${id}`)

  // no component has this id: a snapshot id (it appears in URLs, exports and on
  // the transmit page) leads to the page of its component. Any other answer
  // (401, 403, 404, 410, an error) is "unknown", as before. `redirect()` throws,
  // so it is called outside of the catch.
  const snapshot = await serverBackend(`/snapshots/${encodeURIComponent(id)}`).catch(() => null)
  if (snapshot?.ok) {
    const target = snapshotComponentPath(id, await snapshot.json().catch(() => null))
    if (target) redirect(target)
  }

  // unknown: only a contributor is told what they can do about it
  let contributes = false
  if (await hasServerSession()) {
    const res = await serverBackend('/datasets').catch(() => null)
    if (res?.ok) {
      const datasets = (await res.json()) as DatasetView[]
      contributes = Array.isArray(datasets) && datasets.some((d) => d.roles?.includes('contributor'))
    }
  }
  if (!contributes) notFound()
  return <UnknownTag id={id} />
}
