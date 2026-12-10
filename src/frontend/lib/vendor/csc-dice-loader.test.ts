import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

// lib/vendor/csc-dice-loader.js is a copy of the design system's loader element
// (scripts/build-logo-assets.mjs makes it). The CSP blocks a script tag from
// public/, so the app imports the copy; this keeps the two from drifting apart.
const source = path.resolve(__dirname, '..', '..', '..', '..', 'design-system', 'loader', 'csc-dice-loader.js')
const copy = path.resolve(__dirname, 'csc-dice-loader.js')

test('the vendored dice loader is the design-system file, byte for byte', { skip: !fs.existsSync(source) }, () => {
  assert.ok(fs.readFileSync(copy).equals(fs.readFileSync(source)))
})
