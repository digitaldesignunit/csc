/**
 * What a property row says about its outranked records (the records a stronger
 * source displaced): a link only when there are any. The backend names them for
 * the quantities of the component; for those of one snapshot it does not, so
 * such a row says nothing rather than "none".
 */
export type OutrankedView = { outranked_evidence_ids: Record<string, unknown> }

export type Outranked =
  | { kind: 'unknown' }
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'none' }
  | { kind: 'some'; ids: string[] }

/** `view` is null while it loads and 'failed' when the request did not succeed. */
export function outrankedOf(quantity: string, view: OutrankedView | 'failed' | null): Outranked {
  if (view === null) return { kind: 'loading' }
  if (view === 'failed') return { kind: 'failed' }
  const ids = (view.outranked_evidence_ids[quantity] as string[] | undefined) ?? []
  return ids.length > 0 ? { kind: 'some', ids } : { kind: 'none' }
}
