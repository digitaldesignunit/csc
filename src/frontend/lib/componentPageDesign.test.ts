/**
 * The component page takes design C (decision 8.208): one snapshot element, the
 * rail under the viewer; the History card no longer lists snapshots; the colour
 * roles of the site live in globals.css, for the light and the dark theme.
 *
 * Run: npm test
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = (path: string) => readFileSync(path, 'utf8')

test('the History card does not list the snapshots; the rail does, in its Details', () => {
  const card = read('components/components/detail/ComponentHistoryCard.tsx')
  const rail = read('components/components/detail/ComponentSnapshotRail.tsx')
  const page = read('components/components/detail/ComponentPageView.tsx')
  assert.doesNotMatch(card, /SnapshotRows|VersionRows|showSnapshotRows/)
  assert.match(rail, /<ComponentSnapshotRows /)
  assert.match(page, /<ComponentSnapshotRail /)
  assert.doesNotMatch(page, /ComponentHeaderStrip/)
})

test('the page lays out by the width of its content (container query, 70rem), not of the viewport', () => {
  const page = read('components/components/detail/ComponentPageView.tsx')
  assert.match(page, /@container/)
  assert.match(page, /@min-\[70rem\]:grid-cols-/)
  assert.doesNotMatch(page, /lg:grid-cols/)
})

const css = read('app/globals.css')
const block = (selector: string) => {
  const start = css.indexOf(String.fromCharCode(10) + `${selector} {`)
  assert.ok(start >= 0, selector)
  return css.slice(start, css.indexOf(String.fromCharCode(10) + '}', start))
}

test('the colour roles are set for both themes (8.208)', () => {
  for (const selector of [':root', '.dark']) {
    const body = block(selector)
    for (const token of ['--ds-link', '--ds-info-bg', '--ds-info-text', '--ds-warn-bg', '--ds-bad-bg', '--ds-canvas', '--primary', '--ring']) {
      assert.match(body, new RegExp(`${token}:`), `${selector} ${token}`)
    }
  }
  assert.match(block(':root'), /--ds-link: #002cff/)
  assert.match(block(':root'), /--primary: #ef509c/)
  assert.match(block(':root'), /--ds-info-bg: #a8ccc7/)
  assert.match(block('.dark'), /--primary: #4080ff/)
  assert.match(block('.dark'), /--ds-teal: #5cd6c9/)
})

test('a selected segment has no underline', () => {
  assert.match(block(':root'), /--ds-sel-line: transparent/)
  assert.doesNotMatch(read('components/ui/segmented-control.tsx'), /inset_0_-2px/)
})
