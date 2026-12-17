import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { OTHER_COLORS, PALETTES, colorKey, colorMap, keyLabel, legendOf, type ColorMode } from './mapColors'

const MODES: ColorMode[] = ['light', 'dark']

type Over = { dataset?: string | null; material?: string | null; shape_class?: string | null; in_place?: boolean }
const P = (id: string, over: Over = {}) => ({ id, ...over })

test('the key of a point depends on the colouring', () => {
  const point = { dataset: 'a', material: 'concrete', shape_class: 'linear', in_place: true }
  assert.equal(colorKey(point, 'dataset'), 'a')
  assert.equal(colorKey(point, 'material'), 'concrete')
  assert.equal(colorKey(point, 'shape_class'), 'linear')
  assert.equal(colorKey(point, 'circulation'), 'in_place')
  assert.equal(colorKey({}, 'circulation'), 'not_in_place')
  assert.equal(colorKey({}, 'dataset'), '')
})

test('labels: shape class and circulation by words, material by its label', () => {
  assert.equal(keyLabel('shape_class', 'linear'), 'Linear')
  assert.equal(keyLabel('circulation', 'in_place'), 'In place')
  assert.equal(keyLabel('circulation', 'not_in_place'), 'Not in place')
  assert.equal(keyLabel('material', 'concrete', { material: () => 'Concrete' }), 'Concrete')
  assert.equal(keyLabel('dataset', ''), 'Not stated')
})

test('the legend lists the most frequent value first with its count', () => {
  const points = [
    P('1', { dataset: 'b' }), P('2', { dataset: 'a' }), P('3', { dataset: 'a' }), P('4', { dataset: 'a' }), P('5', {}),
  ]
  for (const mode of MODES) {
    const legend = legendOf(points, 'dataset', mode)
    assert.deepEqual(legend.map((e) => [e.key, e.count]), [['a', 3], ['b', 1], ['', 1]])
    assert.equal(legend[0].color, PALETTES[mode][0])
    assert.equal(legend[1].color, PALETTES[mode][1])
    assert.equal(legend[2].color, OTHER_COLORS[mode])
    assert.equal(legend[2].label, 'Not stated')
  }
})

test('the sets hold eight colours and their grey, as in 8.215', () => {
  assert.deepEqual(PALETTES.light, ['#3687fa', '#a98504', '#8c006b', '#086b16', '#3b31bf', '#c446bd', '#06997e', '#d01840'])
  assert.deepEqual(PALETTES.dark, ['#2cb2fe', '#c79512', '#fd69be', '#1ae88d', '#575ae8', '#b030aa', '#129a75', '#db2e1e'])
  assert.deepEqual(OTHER_COLORS, { light: '#9ca3af', dark: '#6b7280' })
})

test('after eight values the rest share one colour', () => {
  const points = Array.from({ length: 11 }, (_, i) => P(String(i), { dataset: `d${String(i).padStart(2, '0')}` }))
  for (const mode of MODES) {
    const legend = legendOf(points, 'dataset', mode)
    assert.equal(legend.length, 9)
    assert.deepEqual(legend[8], { key: '__other__', label: 'Other', color: OTHER_COLORS[mode], count: 3 })
    const colors = colorMap(points, 'dataset', mode)
    assert.equal(colors.get('0'), PALETTES[mode][0])
    assert.equal(colors.get('7'), PALETTES[mode][7])
    assert.equal(colors.get('8'), OTHER_COLORS[mode])
  }
})

test('circulation has two fixed colours and only what is there', () => {
  for (const mode of MODES) {
    const both = legendOf([P('1', { in_place: true }), P('2', {})], 'circulation', mode)
    assert.deepEqual(both.map((e) => e.key), ['in_place', 'not_in_place'])
    assert.deepEqual(both.map((e) => e.color), [PALETTES[mode][0], PALETTES[mode][1]])
  }
  assert.deepEqual(legendOf([P('1', {})], 'circulation', 'light').map((e) => e.key), ['not_in_place'])
})

test('the colour of a point follows its value', () => {
  const colors = colorMap([P('1', { dataset: 'a' }), P('2', { dataset: 'b' }), P('3', { dataset: 'a' })], 'dataset', 'light')
  assert.equal(colors.get('1'), colors.get('3'))
  assert.notEqual(colors.get('1'), colors.get('2'))
})

// THE LIMITS OF 8.215 -----------------------------------------------------------
// Distance: Euclidean in OKLab times 100. Colour blindness: Machado, Oliveira and
// Fernandes (2009) at severity 1, applied to linear RGB.
type Rgb = [number, number, number]

const linear = (hex: string): Rgb => [1, 3, 5].map((i) => {
  const c = parseInt(hex.slice(i, i + 2), 16) / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}) as Rgb

const SIMULATE: Record<'protanopia' | 'deuteranopia', Rgb[]> = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
}

const seenBy = (rgb: Rgb, matrix: Rgb[]): Rgb =>
  matrix.map((row) => Math.max(0, Math.min(1, row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2]))) as Rgb

const oklab = ([r, g, b]: Rgb): Rgb => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

const distance = (a: Rgb, b: Rgb) => 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

const contrast = (a: string, b: string) => {
  const luminance = (hex: string) => {
    const [r, g, blue] = linear(hex)
    return 0.2126 * r + 0.7152 * g + 0.0722 * blue
  }
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}

const background = (selector: string) => {
  const css = readFileSync('app/globals.css', 'utf8').replace(/\r\n/g, '\n')
  const start = css.indexOf(`\n${selector} {`)
  const body = css.slice(start, css.indexOf('\n}', start))
  const found = body.match(/^\s*--background:\s*(#[0-9a-f]{6})/m)
  assert.ok(found, `${selector} --background`)
  return found[1]
}

test('every pair of a set stays apart, also for red-green blindness (8.215)', () => {
  for (const mode of MODES) {
    const set = PALETTES[mode]
    for (let i = 0; i < set.length; i++) {
      for (let j = i + 1; j < set.length; j++) {
        const pair = `${mode} ${set[i]} ${set[j]}`
        const [a, b] = [linear(set[i]), linear(set[j])]
        assert.ok(distance(oklab(a), oklab(b)) >= 15, `${pair} normal sight`)
        for (const [kind, matrix] of Object.entries(SIMULATE)) {
          const d = distance(oklab(seenBy(a, matrix)), oklab(seenBy(b, matrix)))
          assert.ok(d >= 8, `${pair} ${kind}: ${d.toFixed(1)}`)
        }
      }
    }
  }
})

test('every colour of a set shows on the page background (8.215)', () => {
  for (const [mode, selector] of [['light', ':root'], ['dark', '.dark']] as const) {
    const ground = background(selector)
    for (const color of PALETTES[mode]) {
      assert.ok(contrast(color, ground) >= 3, `${mode} ${color}: ${contrast(color, ground).toFixed(2)}`)
    }
  }
})
