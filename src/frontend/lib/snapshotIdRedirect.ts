import { isTombstone } from '@/lib/backend'
import { uuidFromScan } from '@/lib/scanIds'

/**
 * Where `/id/<snapshot id>` leads (spec section 7.5, decision 8.201), from the
 * body of `GET /snapshots/{id}` when it answered 200: a snapshot the caller
 * sees in full leads to the component page of that snapshot; a withdrawn one
 * seen only as a tombstone (8.17) to the component page without `?snapshot=`,
 * since the page cannot compose a snapshot the caller sees only as a
 * tombstone. `null`: the body names no component, so the page goes on as for an
 * unknown id.
 */
export function snapshotComponentPath(snapshotId: string, body: unknown): string | null {
  if (!body || typeof body !== 'object') return null
  const identity = uuidFromScan((body as { identity_id?: unknown }).identity_id as string | null | undefined)
  if (!identity) return null
  const base = `/components/${encodeURIComponent(identity)}`
  if (isTombstone(body)) return body.kind === 'snapshot' ? base : null
  return `${base}?snapshot=${encodeURIComponent(snapshotId)}`
}
