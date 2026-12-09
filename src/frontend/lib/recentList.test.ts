/**
 * What leaves the sidebar "Recent" list (8.203): a component that is deleted
 * from the web or whose page answers 404 or 410.
 *
 * Run: npm test
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { componentIdOfPath, withoutComponent } from './recentList'

const A = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b'
const B = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'

test('a component leaves the list, others stay in their order', () => {
  const items = [{ id: A, label: '#1' }, { id: B, label: '#2' }]
  assert.deepEqual(withoutComponent(items, A), [{ id: B, label: '#2' }])
  assert.deepEqual(withoutComponent(items, A.toUpperCase()), [{ id: B, label: '#2' }])
  assert.deepEqual(withoutComponent(items, 'unknown'), items)
  assert.deepEqual(withoutComponent([], A), [])
})

test('only the component page itself names a component to forget', () => {
  assert.equal(componentIdOfPath(`/components/${A}`), A)
  assert.equal(componentIdOfPath(`/components/${A}/`), A)
  assert.equal(componentIdOfPath(`/components/${A}/edit`), null)
  assert.equal(componentIdOfPath(`/components/${A}/snapshot/${B}`), null)
  assert.equal(componentIdOfPath('/components'), null)
  assert.equal(componentIdOfPath('/components/not-an-id'), null)
  assert.equal(componentIdOfPath(`/id/${A}`), null)
  assert.equal(componentIdOfPath(null), null)
})
