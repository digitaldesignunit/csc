/**
 * Reading a scanned tag, and what the availability answer says of it.
 *
 * Run: npm test
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { isUnknownTag, uuidFromScan } from './scanIds'

const ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b'

test('a bare id and a url that ends in an id are read', () => {
  assert.equal(uuidFromScan(ID.toUpperCase()), ID)
  assert.equal(uuidFromScan(`https://example.org/id/${ID}`), ID)
  assert.equal(uuidFromScan('not an id'), null)
  assert.equal(uuidFromScan(null), null)
})

test('only a tag no component has and no snapshot has is unknown (8.203)', () => {
  assert.equal(isUnknownTag({ available: true, conflict: null }), true)
  assert.equal(isUnknownTag({ available: false, conflict: 'identity' }), false)
  // a snapshot id: there is nothing to record, the id leads to its component
  assert.equal(isUnknownTag({ available: false, conflict: 'snapshot' }), false)
  assert.equal(isUnknownTag({}), false)
  assert.equal(isUnknownTag(null), false)
})
