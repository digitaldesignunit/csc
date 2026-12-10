// Round 5: one renderer for every loader cube. Filled faces with an outline all around and on every edge,
// big letters C, S, C (Space Mono) on three faces that meet at a corner, pips 5, 2, 6 opposite them.
//   A "tumble" -- quarter turns with hops, the round-2 timing (2.6 s), lands flat with C left, S top, C right
//   B "corner" -- like A, but between two flat landings the cube bounces once on a corner (2.7 s)
//   C "pair"   -- two cubes drop in, then hop and tumble; the front cube shows the 6, the back cube C S C
// Works in node (screens, logo) and in the browser (bundled by loader5.mjs into <csc-dice-loader>).
import { die, mul, Rx, Ry, Rz, axisAngle, fitR, FACES, app, PIPS, G, decodePath, shade4 } from './dice3d.mjs'
import { GLYPHS } from './glyphs-data.js'

const GL = { C: decodePath(GLYPHS.mono.C), S: decodePath(GLYPHS.mono.S) }
const ROT = [[1, 0, 0, 1, 0, 0], [0, 1, -1, 0, 120, 0], [-1, 0, 0, -1, 120, 120], [0, -1, 1, 0, 0, 120]] // about the face centre
const LIGHT = (() => { const v = [-0.42, 0.78, 0.46], l = Math.hypot(...v); return v.map((x) => x / l) })()
export const COLORS = { petrol: 'var(--csc-petrol,#004E73)', teal: 'var(--csc-teal,#17A698)', line: 'var(--csc-line,#03141B)', shadow: 'var(--csc-shadow,#000)' }

const vadd = (a, b) => a.map((x, k) => x + b[k])
function faceAffine(R, h, at, f) {
  const P = (p) => { const q = app(R, p); return [at[0] + q[0] * h, at[1] - q[1] * h] }
  const o = P(f.o), pu = P(vadd(f.o, f.u)), pv = P(vadd(f.o, f.v))
  return { P, m: [(pu[0] - o[0]) / 60, (pu[1] - o[1]) / 60, (pv[0] - o[0]) / 60, (pv[1] - o[1]) / 60, o[0], o[1]] }
}

// Which face shows what, and how each face's content is turned so it stands upright in the rest pose R.
// show "letters": C S C on the three visible faces (S on the one facing up). show "pips": 6 on the face that points most upwards.
export function cubeSpec(R, show = 'letters') {
  const vis = FACES.map((f) => app(R, f.n)[2]), up = FACES.map((f) => app(R, f.n)[1])
  const tri = [0, 2, 4].map((i) => (vis[i] >= vis[i + 1] ? i : i + 1)) // one face per axis: the visible corner
  const c = Array(6)
  if (show === 'letters') {
    const s = tri.reduce((a, b) => (up[a] >= up[b] ? a : b))
    let pip = [5, 2]
    for (const i of tri) { c[i] = i === s ? 'S' : 'C'; c[i ^ 1] = i === s ? 6 : pip.shift() }
  } else {
    const six = tri.reduce((a, b) => (up[a] >= up[b] ? a : b))
    let pip = [5, 2]
    for (const i of tri) { c[i] = i === six ? 6 : pip.shift(); c[i ^ 1] = i === six ? 'S' : 'C' }
  }
  const rot = FACES.map((f) => {
    const { m } = faceAffine(R, 1, [0, 0], f)
    let best = 0, bs = -9
    ROT.forEach((r, k) => {
      const v = [r[2] * -1, r[3] * -1] // the glyph's "up" (0, -1) after the turn
      const s = [m[0] * v[0] + m[2] * v[1], m[1] * v[0] + m[3] * v[1]]
      const sc = -s[1] / (Math.hypot(...s) || 1)
      if (sc > bs + 1e-6) { bs = sc; best = k }
    })
    return best
  })
  return { c, rot }
}

// SVG for one cube. extraMask: more black shapes for the mask (to hide this cube behind another one).
// The parts of one cube: face quads (colour role + light overlay), cut-outs, outline, inner edges. Used by cubeSVG and the logo export.
export function cubeParts({ R, size = 100, at = [0, 0], spec, w = null, prec = 1 }) {
  const h = size / 2, ww = w ?? size * 0.06
  const parts = []
  const d = die({ R, size, at, w: ww, wi: ww * 0.72, rho: size * 0.14, faceVals: [1, 1, 1, 1, 1, 1], csc: -1 })
  let knock = ''
  FACES.forEach((f, fi) => {
    const nv = app(R, f.n)
    if (nv[2] < 0.01) return
    const { P, m } = faceAffine(R, h, at, f)
    const c0 = f.o, c1 = vadd(f.o, f.u.map((x) => 2 * x)), c2 = vadd(c1, f.v.map((x) => 2 * x)), c3 = vadd(f.o, f.v.map((x) => 2 * x))
    const pd = 'M' + [c0, c1, c2, c3].map((p) => P(p).map((v) => v.toFixed(prec)).join(' ')).join('L') + 'Z'
    const cont = spec.c[fi]
    const [oc, oa] = shade4(nv[0] * LIGHT[0] + nv[1] * LIGHT[1] + nv[2] * LIGHT[2])
    parts.push({ d: pd, role: cont === 'S' || cont === 6 ? 'teal' : 'petrol', oc, oa })
    if (nv[2] < 0.06) return
    if (typeof cont === 'string') knock += GL[cont].transform(ROT[spec.rot[fi]]).transform(m).d(prec)
    else for (const [i, j] of PIPS[cont]) {
      const r = ROT[spec.rot[fi]], x = r[0] * G[i] + r[2] * G[j] + r[4], y = r[1] * G[i] + r[3] * G[j] + r[5]
      const q = [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
      // a pip is a circle in face space: an ellipse on screen, spanned by the face axes
      const ax = [m[0] * 10, m[1] * 10], ay = [m[2] * 10, m[3] * 10], K = 0.5523
      const pt = (a, b) => `${(q[0] + a[0] + b[0]).toFixed(prec)} ${(q[1] + a[1] + b[1]).toFixed(prec)}`
      const neg = (v) => [-v[0], -v[1]], sc = (v, s) => [v[0] * s, v[1] * s], Z = [0, 0]
      knock += `M${pt(ax, Z)}C${pt(ax, sc(ay, K))} ${pt(sc(ax, K), ay)} ${pt(Z, ay)}C${pt(sc(neg(ax), K), ay)} ${pt(neg(ax), sc(ay, K))} ${pt(neg(ax), Z)}` +
        `C${pt(neg(ax), sc(neg(ay), K))} ${pt(sc(neg(ax), K), neg(ay))} ${pt(Z, neg(ay))}C${pt(sc(ax, K), neg(ay))} ${pt(ax, sc(neg(ay), K))} ${pt(ax, Z)}Z`
    }
  })
  return { faces: parts, knock, sil: d.sil, inner: d.inner, w: ww }
}

export function cubeSVG({ R, size = 100, at = [0, 0], spec, id, box, w = null, prec = 1, extraMask = '' }) {
  const p = cubeParts({ R, size, at, spec, w, prec }), d = p, ww = p.w, knock = p.knock
  const faces = p.faces.map((f) => `<path d="${f.d}" style="fill:${COLORS[f.role]}"/>` + (f.oa > 0.01 ? `<path d="${f.d}" fill="${f.oc}" fill-opacity="${f.oa.toFixed(3)}"/>` : '')).join('')
  const st = `fill="none" stroke-linecap="round" stroke-linejoin="round" style="stroke:${COLORS.line}"`
  return {
    sil: d.sil, w: ww,
    svg: `<clipPath id="${id}c"><path d="${d.sil.d(prec)}"/></clipPath>` +
      `<mask id="${id}k" maskUnits="userSpaceOnUse" x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}">` +
      `<rect x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}" fill="#fff"/><path d="${knock}" fill="#000"/>${extraMask}</mask>` +
      `<g mask="url(#${id}k)"><g clip-path="url(#${id}c)">${faces}</g>` +
      `<path d="${d.sil.d(prec)}" ${st} stroke-width="${ww.toFixed(2)}"/><path d="${d.inner.d(prec)}" ${st} stroke-width="${(ww * 0.72).toFixed(2)}"/></g>`,
  }
}

// ---------- motion ----------
export function bez(x1, y1, x2, y2) { // CSS cubic-bezier timing function
  const B = (a, b, s) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3
  return (x) => { let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; B(x1, x2, m) < x ? (lo = m) : (hi = m) } return B(y1, y2, (lo + hi) / 2) }
}
const lerp = (a, b, p) => a + (b - a) * p
const V = mul(Rx(35.264), Ry(-45)) // camera: from above, looking at a corner (the isometric view of the rest pose)
const HALF = 50 // half an edge in px
export function support(W) { let s = 0; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) s = Math.max(s, -app(W, [x, y, z])[1]); return s }

// A: the round-2 keyframes (rotateX / rotateY, cubic-bezier(.45,0,.3,1.25)), but the cube now rests on the ground
const A = (() => {
  const T = 2600, kt = [0, 0.16, 0.32, 0.48, 0.64].map((x) => x * T), ka = [0, -90, -180, -270, -360], kb = [0, 0, 90, 90, 360]
  const er = bez(0.45, 0, 0.3, 1.25), up = bez(0.2, 0.7, 0.4, 1), dn = bez(0.6, 0, 0.8, 0.3), H = 0.42
  return { T, at(t) {
    let a = ka[4], b = kb[4], lift = 0
    for (let i = 0; i < 4; i++) if (t >= kt[i] && t < kt[i + 1]) {
      const p = (t - kt[i]) / (kt[i + 1] - kt[i]), e = er(p)
      a = lerp(ka[i], ka[i + 1], e); b = lerp(kb[i], kb[i + 1], e)
      lift = p < 0.5 ? H * up(p * 2) : H * (1 - dn(p * 2 - 1))
    }
    return { W: mul(Rx(a), Ry(b)), lift }
  } }
})()

// B: face -> corner (bounce) -> face -> corner (bounce) -> face, then rest. Orientation W = Rx(a) Rz(c).
const B = (() => {
  const T = 2700
  const corner = (c, lo, hi) => { let best = lo, bs = 0; for (let a = lo; a <= hi; a += 0.05) { const s = support(mul(Rx(a), Rz(c))); if (s > bs) { bs = s; best = a } } return best }
  const K = [ // t, a, c, lift height of the hop that starts here
    [0, 0, 0, 0.55], [560, corner(135, -180, -90), 135, 0.4], [1060, -180, 180, 0.55], [1620, corner(315, -360, -270), 315, 0.4], [2120, -360, 360, 0],
  ]
  const ease = [bez(0.5, 0, 0.8, 0.55), bez(0.2, 0.45, 0.35, 1.12), bez(0.5, 0, 0.8, 0.55), bez(0.2, 0.45, 0.35, 1.12)]
  return { T, K, at(t) {
    let a = 0, c = 0, lift = 0
    const last = K[K.length - 1]
    if (t >= last[0]) { a = last[1]; c = last[2]; const s = (t - last[0]) / 150; if (s < 1) lift = 4 * 0.06 * s * (1 - s) }
    for (let i = 0; i < K.length - 1; i++) if (t >= K[i][0] && t < K[i + 1][0]) {
      const p = (t - K[i][0]) / (K[i + 1][0] - K[i][0]), e = ease[i](p)
      a = lerp(K[i][1], K[i + 1][1], e); c = lerp(K[i][2], K[i + 1][2], e); lift = 4 * K[i][3] * p * (1 - p)
    }
    return { W: mul(Rx(a), Rz(c)), lift }
  } }
})()
export const SEQ = { tumble: A, corner: B }
const REST_SPEC = cubeSpec(V, 'letters')

export function cubeFrame(variant, t, uid, box) {
  const S = SEQ[variant], tc = ((t % S.T) + S.T) % S.T, { W, lift } = S.at(tc)
  const hc = lift + support(W), cc = app(V, [0, hc, 0])
  const R = mul(V, W), at = [cc[0] * HALF, -cc[1] * HALF]
  const k = Math.min(1, (hc - 1) / 1.6)
  const rx = HALF * 1.3 * (1 - 0.4 * k)
  const shadow = `<ellipse cx="0" cy="0" rx="${rx.toFixed(1)}" ry="${(rx * 0.577).toFixed(1)}" style="fill:${COLORS.shadow}" opacity="${(0.14 * (1 - 0.7 * k)).toFixed(3)}"/>`
  const cube = cubeSVG({ R, size: 2 * HALF, at, spec: REST_SPEC, id: uid, box })
  return { svg: underCubes(shadow, [cube], uid, box) + cube.svg, sil: cube.sil }
}

// shadows sit on the ground behind the cubes: mask out every cube outline (filled, with its stroke)
function underCubes(shadows, cubes, uid, box) {
  const cut = cubes.map((c) => `<path d="${c.sil.d(1)}" fill="#000" stroke="#000" stroke-width="${c.w.toFixed(2)}" stroke-linejoin="round"/>`).join('')
  return `<mask id="${uid}s" maskUnits="userSpaceOnUse" x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}">` +
    `<rect x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}" fill="#fff"/>${cut}</mask><g mask="url(#${uid}s)">${shadows}</g>`
}

// C: two cubes, the round-3 drop and hop; front cube C S C, back cube the 6 on top. Rest poses traced from the
// reference drawing: both seen from above, the front cube leaning left, the back cube up and to the right.
export const PAIR = {
  intro: 980, T: 1700, gap: 3.5,
  dice: [
    { M: fitR([-210, -60], [150, -130], [50, 210]), size: 86, at: [83, -83], axis: [1, 0.35, -0.6], dx0: -70, dx: 16, delay: 70, H: 62, show: 'pips' },
    { M: fitR([-175, -165], [240, -50], [-40, 260]), size: 100, at: [0, 0], axis: [0.8, -0.2, 0.55], dx0: -90, dx: -12, delay: 0, H: 74, show: 'letters' },
  ],
  VB: null,
}
for (const d of PAIR.dice) {
  d.spec = cubeSpec(d.M, d.show)
  let low = 0; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) low = Math.max(low, -app(d.M, [x, y, z])[1])
  d.ground = d.at[1] + low * d.size / 2 + d.size * 0.04
}
function dropIn(u) {
  const t1 = 430, d1 = 250, d2 = 120
  let lift = 0
  if (u < t1) lift = 300 * (1 - (Math.max(0, u) / t1) ** 2)
  else if (u < t1 + d1) { const s = (u - t1) / d1; lift = 4 * 20 * s * (1 - s) }
  else if (u < t1 + d1 + d2) { const s = (u - t1 - d1) / d2; lift = 4 * 5 * s * (1 - s) }
  const p = Math.min(1, Math.max(0, u / (t1 + d1 + d2 * 0.6)))
  return { lift, spin: 1 - (1 - p) ** 1.7, side: (1 - Math.min(1, Math.max(0, u) / (t1 + d1))) ** 2 }
}
function hop(u, H) {
  const f = 560, d1 = 210, d2 = 110
  let lift = 0
  if (u > 0 && u < f) { const s = u / f; lift = 4 * H * s * (1 - s) }
  else if (u >= f && u < f + d1) { const s = (u - f) / d1; lift = 4 * 13 * s * (1 - s) }
  else if (u >= f + d1 && u < f + d1 + d2) { const s = (u - f - d1) / d2; lift = 4 * 3.5 * s * (1 - s) }
  const p = Math.min(1, Math.max(0, u / (f + d1 * 0.7)))
  return { lift, spin: p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) ** 2, side: Math.sin(Math.PI * Math.min(1, Math.max(0, u / f))) }
}
export function pairFrame(t, uid, box = PAIR.VB || [-150, -250, 400, 400]) {
  const out = [], shadows = []
  for (const d of PAIR.dice) {
    let m, angle, x
    if (t < PAIR.intro) { m = dropIn(t - d.delay); angle = 576 * (1 - m.spin); x = d.at[0] + d.dx0 * m.side }
    else { const u = t - PAIR.intro - d.delay; m = hop(u < 0 ? 0 : u % PAIR.T, d.H); angle = 360 * m.spin; x = d.at[0] + d.dx * m.side }
    const R = mul(d.M, axisAngle(d.axis, angle)), at = [x, d.at[1] - m.lift]
    out.push({ R, at, d })
    const ground = d.ground, k = Math.min(1, m.lift / 160)
    shadows.push(`<ellipse cx="${at[0].toFixed(1)}" cy="${ground.toFixed(1)}" rx="${(d.size * 0.6 * (1 - 0.4 * k)).toFixed(1)}" ry="${(d.size * 0.07 * (1 - 0.4 * k)).toFixed(1)}" style="fill:${COLORS.shadow}" opacity="${(0.12 * (1 - 0.75 * k)).toFixed(3)}"/>`)
  }
  const [b, f] = out
  const front = cubeSVG({ R: f.R, size: f.d.size, at: f.at, spec: f.d.spec, id: uid + 'f', box })
  const occl = `<path d="${front.sil.d(1)}" fill="#000" stroke="#000" stroke-width="${(front.w + 2 * PAIR.gap).toFixed(2)}" stroke-linejoin="round"/>`
  const back = cubeSVG({ R: b.R, size: b.d.size, at: b.at, spec: b.d.spec, id: uid + 'b', box, extraMask: occl })
  return underCubes(shadows.join(''), [back, front], uid, box) + back.svg + front.svg
}
{ // viewBox for C: the rest poses and the hops (the drop-in comes from above the box)
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
  for (let t = PAIR.intro; t < PAIR.intro + PAIR.T + 100; t += 20) for (const d of PAIR.dice) {
    const u = t - PAIR.intro - d.delay, m = hop(u < 0 ? 0 : u % PAIR.T, d.H), R = mul(d.M, axisAngle(d.axis, 360 * m.spin))
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
      const q = app(R, [x, y, z]), px = d.at[0] + d.dx * m.side + q[0] * d.size / 2, py = d.at[1] - m.lift - q[1] * d.size / 2
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py, d.ground + d.size * 0.07)
    }
  }
  const m = 8
  PAIR.VB = [x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m].map((v) => Math.round(v))
}

// viewBox for A and B: the bounds of the whole motion, sampled once
const VBS = {}
export function viewBox(variant) {
  if (VBS[variant]) return VBS[variant]
  let x0 = -HALF * 1.4, x1 = HALF * 1.4, y0 = 0, y1 = HALF * 0.85
  for (let t = 0; t < SEQ[variant].T; t += 20) {
    const { sil } = cubeFrame(variant, t, 'vb', [0, 0, 1, 1])
    for (const s of sil.subs) for (const p of [s.start, ...s.segs.map((g) => g.p)]) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]) }
  }
  const m = 6
  return (VBS[variant] = [x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m].map((v) => Math.round(v)))
}

// Rest pose of a loader as a static scene (the logos): cubes back to front, shadows, the gap around the front cube.
export function restScene(variant) {
  if (variant === 'pair') {
    const cubes = PAIR.dice.map((d) => cubeParts({ R: d.M, size: d.size, at: d.at, spec: d.spec }))
    const shadows = PAIR.dice.map((d) => ({ cx: d.at[0], cy: d.ground, rx: d.size * 0.6, ry: d.size * 0.07, op: 0.12 }))
    return { cubes, shadows, gap: PAIR.gap }
  }
  const { W } = SEQ[variant].at(0), hc = support(W), cc = app(V, [0, hc, 0])
  const cube = cubeParts({ R: mul(V, W), size: 2 * HALF, at: [cc[0] * HALF, -cc[1] * HALF], spec: REST_SPEC })
  return { cubes: [cube], shadows: [{ cx: 0, cy: 0, rx: HALF * 1.3, ry: HALF * 1.3 * 0.577, op: 0.14 }], gap: 0 }
}
