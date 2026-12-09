/**
 * The pure parts of the sidebar "Recent" list (decision 8.29): no storage, no
 * session. `lib/recentComponents.ts` keeps the list; this file decides what
 * goes out of it.
 */

export type RecentComponent = { id: string; label: string }

const COMPONENT_PAGE = /^\/components\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i

/** The list without this component (ids compare without regard to case). */
export function withoutComponent(items: RecentComponent[], id: string): RecentComponent[] {
  const wanted = id.toLowerCase()
  return items.filter((item) => item.id.toLowerCase() !== wanted)
}

/**
 * The component id of a component page path (`/components/<id>`), else null. A
 * 404 on any other path below it (`/edit`, a snapshot page) says nothing about
 * the component, so only the page itself counts.
 */
export function componentIdOfPath(pathname: string | null | undefined): string | null {
  const match = (pathname ?? '').match(COMPONENT_PAGE)
  return match ? match[1] : null
}
