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

test('the chart tokens of the scheme DDU put its blue first (8.215 c)', () => {
  assert.match(block(':root'), /--chart-1: #002cff/)
  assert.match(block(':root'), /--chart-2: #ef509c/)
  assert.match(block('.dark'), /--chart-1: #5aa0ff/)
  assert.match(block('.dark'), /--chart-2: #ef509c/)
})

test('every bar and line of Analytics takes --chart-1; the function chart is horizontal bars (8.215 c, d)', () => {
  const page = read('app/analytics/page.tsx')
  assert.doesNotMatch(page, /#[0-9a-fA-F]{3,8}\b|COLORS|PieChart/)
  assert.match(page, /var\(--chart-1\)/)
  assert.match(page, /<RowBarCard title="Original function" items=\{functionsTop\}/)
  assert.match(page, /<RowBarCard title="By original function"/)
})

test('the tooltips and ticks of Analytics take the colours of the mode', () => {
  const page = read('app/analytics/page.tsx')
  const tooltips = page.match(/<Tooltip\b/g) ?? []
  assert.ok(tooltips.length > 0)
  assert.equal(page.match(/<Tooltip \{\.\.\.TOOLTIP_STYLE\}/g)?.length, tooltips.length)
  const axes = page.match(/<[XY]Axis\b/g) ?? []
  assert.equal(page.match(/<[XY]Axis [^>]*tick=\{AXIS_TICK\}/g)?.length, axes.length)
})

test('a selected segment has no underline', () => {
  assert.match(block(':root'), /--ds-sel-line: transparent/)
  assert.doesNotMatch(read('components/ui/segmented-control.tsx'), /inset_0_-2px/)
})

test('the scheme DDU keeps its values and the scheme CSC has its own, light and dark (8.209)', () => {
  const values = (selector: string) => {
    const found = new Map<string, string>()
    for (const [, token, value] of block(selector).matchAll(/^\s*(--[\w-]+):\s*([^;]+);/gm)) found.set(token, value)
    return found
  }
  const expected = {
    'html[data-scheme="csc"]': {
      '--primary': '#004e73', '--primary-foreground': '#ffffff', '--accent': '#004e73', '--sidebar-primary': '#004e73',
      '--ds-accent': '#004e73', '--ds-link': '#00796e', '--ds-focus': '#00796e', '--ring': '#00796e',
      '--chart-1': '#004e73', '--chart-2': '#17a698', '--ds-mesh': '#004e73',
      '--csc-petrol': '#004e73', '--csc-teal': '#17a698',
    },
    'html[data-scheme="csc"].dark': {
      '--primary': '#2f8db0', '--primary-foreground': '#000000', '--accent': '#2f8db0', '--sidebar-primary': '#2f8db0',
      '--ds-accent': '#2f8db0', '--ds-link': '#5cd6c9', '--ds-focus': '#5cd6c9', '--ring': '#5cd6c9',
      '--chart-1': '#2f8db0', '--chart-2': '#5cd6c9', '--ds-mesh': '#2f8db0',
      '--csc-petrol': '#2f8db0', '--csc-teal': '#5cd6c9',
    },
    ':root': { '--csc-petrol': '#b8195f', '--csc-teal': '#ef509c', '--ds-mesh': '#ef509c' },
    '.dark': { '--csc-petrol': '#4080ff', '--csc-teal': '#002cff', '--ds-mesh': '#4080ff' },
  }
  for (const [selector, tokens] of Object.entries(expected)) {
    for (const [token, value] of Object.entries(tokens)) assert.equal(values(selector).get(token), value, `${selector} ${token}`)
  }
  // the information pills keep the teal of the scheme DDU in both schemes
  for (const selector of ['html[data-scheme="csc"]', 'html[data-scheme="csc"].dark']) {
    for (const token of ['--ds-info-bg', '--ds-info-text', '--ds-teal']) assert.equal(values(selector).has(token), false, `${selector} ${token}`)
  }
  // the light CSC selector also wins over `.dark`, so the dark block must set everything the light one sets
  assert.deepEqual([...values('html[data-scheme="csc"].dark').keys()], [...values('html[data-scheme="csc"]').keys()])
  // no pink and no DDU blue in the scheme CSC
  for (const selector of ['html[data-scheme="csc"]', 'html[data-scheme="csc"].dark']) {
    assert.doesNotMatch(block(selector), /#(ef509c|b8195f|d6146f|f6c0d9|002cff|4080ff|6c86ff|5aa0ff)/i)
  }
})
