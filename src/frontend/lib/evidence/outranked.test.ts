import assert from 'node:assert/strict'
import { test } from 'node:test'

import { outrankedOf } from './outranked'

const view = { outranked_evidence_ids: { density: ['e1', 'e2'], cover_depth: [] } }

test('a quantity with outranked records lists them', () => {
  assert.deepEqual(outrankedOf('density', view), { kind: 'some', ids: ['e1', 'e2'] })
})

test('a quantity without any says none', () => {
  assert.deepEqual(outrankedOf('elastic_modulus', view), { kind: 'none' })
  assert.deepEqual(outrankedOf('cover_depth', view), { kind: 'none' })
})

test('it does not say none before the answer is there, or when the request failed', () => {
  assert.deepEqual(outrankedOf('density', null), { kind: 'loading' })
  assert.deepEqual(outrankedOf('density', 'failed'), { kind: 'failed' })
})
