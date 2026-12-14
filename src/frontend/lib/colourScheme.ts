/**
 * The colour scheme (decision 8.209), beside light / dark / system: `ddu` (default) or `csc`. It is kept on
 * the device in a cookie, which the server layout reads for the first paint and Settings writes. On <html>
 * it is the attribute `data-scheme="csc"` (nothing for DDU). An attribute and not a class: next-themes owns
 * the class of <html>, and React would write the whole class again when the layout is rendered again.
 */
export type ColourScheme = 'ddu' | 'csc'

export const SCHEME_COOKIE = 'csc_scheme'
const SCHEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

export function parseScheme(value: string | undefined): ColourScheme {
  return value === 'csc' ? 'csc' : 'ddu'
}

/** The value of `data-scheme` on <html>: none for the default. */
export function schemeAttribute(scheme: ColourScheme): 'csc' | undefined {
  return scheme === 'csc' ? 'csc' : undefined
}

/** Write the cookie and switch the page at once, without a reload. */
export function applyScheme(scheme: ColourScheme, doc: Document = document): void {
  doc.cookie = `${SCHEME_COOKIE}=${scheme}; path=/; max-age=${SCHEME_COOKIE_MAX_AGE}; samesite=lax`
  const value = schemeAttribute(scheme)
  if (value) doc.documentElement.setAttribute('data-scheme', value)
  else doc.documentElement.removeAttribute('data-scheme')
}
