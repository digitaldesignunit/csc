/**
 * The colour scheme (decision 8.209): the cookie, the attribute the server layout puts on <html>, the
 * Settings control, and that next-themes leaves the attribute alone.
 *
 * Run: npm test
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { SCHEME_COOKIE, applyScheme, parseScheme, schemeAttribute } from './colourScheme'

test('anything but "csc" is the default, DDU', () => {
  assert.equal(parseScheme('csc'), 'csc')
  for (const value of ['ddu', 'CSC', '', 'dark', undefined]) assert.equal(parseScheme(value), 'ddu')
  assert.equal(schemeAttribute('csc'), 'csc')
  assert.equal(schemeAttribute('ddu'), undefined)
})

const fakeDocument = () => {
  const attributes = new Map<string, string>()
  return {
    cookie: '',
    attributes,
    documentElement: {
      setAttribute: (name: string, value: string) => { attributes.set(name, value) },
      removeAttribute: (name: string) => { attributes.delete(name) },
    },
  }
}

test('choosing writes the cookie (path /, one year, Lax, readable by script) and switches <html>', () => {
  const doc = fakeDocument()
  applyScheme('csc', doc as unknown as Document)
  assert.equal(doc.cookie, `${SCHEME_COOKIE}=csc; path=/; max-age=31536000; samesite=lax`)
  assert.equal(doc.attributes.get('data-scheme'), 'csc')
  applyScheme('ddu', doc as unknown as Document)
  assert.match(doc.cookie, /^csc_scheme=ddu;/)
  assert.doesNotMatch(doc.cookie, /httponly/i)
  assert.equal(doc.attributes.has('data-scheme'), false)
})

test('the server layout sets the attribute from the cookie', () => {
  const layout = readFileSync('app/layout.tsx', 'utf8')
  assert.match(layout, /parseScheme\(\(await cookies\(\)\)\.get\(SCHEME_COOKIE\)\?\.value\)/)
  assert.match(layout, /<html lang="en" data-scheme=\{schemeAttribute\(scheme\)\}/)
})

test('Settings offers both schemes and applies the choice; the sidebar menu offers none', () => {
  const settings = readFileSync('components/settings/ThemeSettingsSection.tsx', 'utf8')
  assert.match(settings, /aria-label="Colour scheme"/)
  assert.match(settings, /applyScheme\(/)
  assert.doesNotMatch(readFileSync('components/layout/AppSidebar.tsx', 'utf8'), /colourScheme|Colour scheme/)
})

test('next-themes writes the class of <html> only, never data-scheme', () => {
  const layout = readFileSync('app/layout.tsx', 'utf8')
  assert.match(layout, /attribute="class"/)
  assert.doesNotMatch(layout, /attribute=\{?\[?['"]data-scheme/)
})
