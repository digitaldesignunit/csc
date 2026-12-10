import assert from 'node:assert/strict'
import test from 'node:test'

import { PREVIEW_WIDTHS, forcedDark, previewHtml, testFailure } from '@/lib/mailPreview'

const HTML = '<style>@media (prefers-color-scheme: dark) { .a { color: #fff } }</style><p class="a">x</p>'

test('the dark preview makes the dark block unconditional', () => {
  assert.ok(!forcedDark(HTML).includes('prefers-color-scheme'))
  assert.ok(forcedDark(HTML).includes('@media all'))
  assert.equal(previewHtml(HTML, 'light'), HTML)
  assert.equal(previewHtml(HTML, 'dark'), forcedDark(HTML))
})

test('the logos of the mail are shown from data URLs in the preview', () => {
  const mail = '<img src="https://csc.example.org/logo/csc-mail-light.png" width="168" alt="x">'
    + '<img src="https://csc.example.org/logo/csc-mail-dark.png" width="168" alt="x"><a href="https://csc.example.org/">y</a>'
  const logos = { light: 'data:image/png;base64,AAAA', dark: 'data:image/png;base64,BBBB' }
  assert.equal(previewHtml(mail, 'light', logos),
    '<img src="data:image/png;base64,AAAA" width="168" alt="x"><img src="data:image/png;base64,BBBB" width="168" alt="x"><a href="https://csc.example.org/">y</a>')
  // nothing given, or only one of them: the rest is left as it is
  assert.equal(previewHtml(mail, 'light'), mail)
  assert.equal(previewHtml(mail, 'light', null), mail)
  assert.ok(previewHtml(mail, 'light', { dark: logos.dark }).includes('csc-mail-light.png'))
  assert.ok(previewHtml(mail, 'light', { dark: logos.dark }).includes(logos.dark))
  const dark = previewHtml(`<style>${'@media (prefers-color-scheme: dark) {}'}</style>${mail}`, 'dark', logos)
  assert.ok(dark.includes(logos.light) && dark.includes(logos.dark) && dark.includes('@media all'))
})

test('a mail without a dark block is left as it is', () => {
  assert.equal(forcedDark('<p>x</p>'), '<p>x</p>')
})

test('a phone is narrower than a desktop client', () => {
  assert.ok(PREVIEW_WIDTHS.phone < PREVIEW_WIDTHS.desktop)
})

test('a failed send shows the reason when there is one', () => {
  assert.equal(testFailure(new Error('The mail was not sent: refused')), 'The mail was not sent: refused')
  assert.match(testFailure(null), /could not be sent/)
})
