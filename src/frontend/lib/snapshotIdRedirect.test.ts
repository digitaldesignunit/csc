import assert from 'node:assert/strict'
import { test } from 'node:test'

import { snapshotComponentPath } from './snapshotIdRedirect'

const IDENTITY = '05202ad6-e443-4510-8820-ef8c88f33cd6'
const SNAPSHOT = '58551642-490e-4fef-92a5-05d56319dcb7'

test('a snapshot the caller sees leads to the component page of that snapshot', () => {
  const body = { _id: SNAPSHOT, identity_id: IDENTITY, version: 2, status: 'published' }
  assert.equal(snapshotComponentPath(SNAPSHOT, body), `/components/${IDENTITY}?snapshot=${SNAPSHOT}`)
})

test('a tombstone leads to the component page without ?snapshot=', () => {
  const body = { _id: SNAPSHOT, kind: 'snapshot', status: 'withdrawn', identity_id: IDENTITY, version: 1 }
  assert.equal(snapshotComponentPath(SNAPSHOT, body), `/components/${IDENTITY}`)
})

test('a tombstone of another kind, or a body without a component id, leads nowhere', () => {
  assert.equal(snapshotComponentPath(SNAPSHOT, { _id: SNAPSHOT, kind: 'identity', status: 'withdrawn', identity_id: IDENTITY }), null)
  assert.equal(snapshotComponentPath(SNAPSHOT, { _id: SNAPSHOT, status: 'published' }), null)
  assert.equal(snapshotComponentPath(SNAPSHOT, { _id: SNAPSHOT, identity_id: null }), null)
  assert.equal(snapshotComponentPath(SNAPSHOT, null), null)
  assert.equal(snapshotComponentPath(SNAPSHOT, 'text'), null)
})

test('an identity_id that is no UUID is not used in a path', () => {
  assert.equal(snapshotComponentPath(SNAPSHOT, { _id: SNAPSHOT, identity_id: '../admin' }), null)
  assert.equal(snapshotComponentPath(SNAPSHOT, { _id: SNAPSHOT, identity_id: `${IDENTITY}/../x` }), null)
})
