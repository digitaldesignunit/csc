/**
 * The snapshot rail of the component page: which markers stay when only some fit.
 * The first, the last, the one on screen and the current one always stay; the
 * rest fill by distance from the one on screen; each gap costs one slot.
 *
 * Run: npm test
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { pickVisible } from './snapshotRailPick'

const list = (set: Set<number>) => [...set].sort((a, b) => a - b)

test('everything fits: all markers are shown', () => {
  assert.deepEqual(list(pickVisible(2, [0, 1], 1, 5)), [0, 1])
  assert.deepEqual(list(pickVisible(6, [0, 5], 1, 6)), [0, 1, 2, 3, 4, 5])
})

test('the first, the last, the one on screen and the current one stay', () => {
  // six snapshots, on screen v1, current v1: four slots = v0, v1, a gap, v5
  const shown = pickVisible(6, [0, 5, 1, 1], 1, 4)
  assert.deepEqual(list(shown), [0, 1, 5])
})

test('a gap costs one slot and the rest fill by distance from the one on screen', () => {
  // ten snapshots, on screen v4, six slots: v0 v4 v9 plus neighbours, gaps counted
  const shown = pickVisible(10, [0, 9, 4, 4], 4, 6)
  for (const required of [0, 4, 9]) assert.ok(shown.has(required))
  let gaps = 0
  for (let i = 0; i < 10; i += 1) if (!shown.has(i) && (i === 0 || shown.has(i - 1))) gaps += 1
  assert.ok(shown.size + gaps <= 6, `${shown.size} markers and ${gaps} gaps`)
  assert.ok(shown.has(3) || shown.has(5), 'a neighbour of the one on screen is shown')
})

test('with no room the required markers still stay', () => {
  const shown = pickVisible(8, [0, 7, 3, 5], 3, 1)
  assert.deepEqual(list(shown), [0, 3, 5, 7])
})
