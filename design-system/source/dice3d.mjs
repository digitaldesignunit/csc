// Minimal 3D dice: orthographic projection of a rotated cube, drawn as line art.
// Silhouette = convex hull of the projected corners with filleted corners; inner edges = edges between
// two visible faces, trimmed where they meet a fillet; face content (pips, or C S C on the "three")
// mapped onto each visible face with the face's exact affine projection.
// Works in node and in the browser (no dependencies apart from geom.mjs).
import { Path, letterC, letterS, letterCd, letterSd, roundedRect, cscThree } from './geom.mjs'

// ---------- small linear algebra ----------
export const mul = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]))
export const app = (M, v) => [M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2], M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2], M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]]
const r = (d) => (d * Math.PI) / 180
export const Rx = (d) => [[1, 0, 0], [0, Math.cos(r(d)), -Math.sin(r(d))], [0, Math.sin(r(d)), Math.cos(r(d))]]
export const Ry = (d) => [[Math.cos(r(d)), 0, Math.sin(r(d))], [0, 1, 0], [-Math.sin(r(d)), 0, Math.cos(r(d))]]
export const Rz = (d) => [[Math.cos(r(d)), -Math.sin(r(d)), 0], [Math.sin(r(d)), Math.cos(r(d)), 0], [0, 0, 1]]
export function axisAngle(axis, d) {
  const l = Math.hypot(...axis), [x, y, z] = axis.map((v) => v / l), c = Math.cos(r(d)), s = Math.sin(r(d)), t = 1 - c
  return [[t * x * x + c, t * x * y - s * z, t * x * z + s * y], [t * x * y + s * z, t * y * y + c, t * y * z - s * x], [t * x * z - s * y, t * y * z + s * x, t * z * z + c]]
}
// pose: tilt in the picture plane (z), then pitch (x), after yaw (y)
export const pose = (yaw, pitch, roll) => mul(Rz(roll), mul(Rx(pitch), Ry(yaw)))

// ---------- the die ----------
export const FACES = [
  { n: [0, 0, 1], o: [-1, 1, 1], u: [1, 0, 0], v: [0, -1, 0], val: 3 },
  { n: [0, 0, -1], o: [1, 1, -1], u: [-1, 0, 0], v: [0, -1, 0], val: 4 },
  { n: [1, 0, 0], o: [1, 1, 1], u: [0, 0, -1], v: [0, -1, 0], val: 2 },
  { n: [-1, 0, 0], o: [-1, 1, -1], u: [0, 0, 1], v: [0, -1, 0], val: 5 },
  { n: [0, 1, 0], o: [-1, 1, -1], u: [1, 0, 0], v: [0, 0, 1], val: 1 },
  { n: [0, -1, 0], o: [-1, -1, 1], u: [1, 0, 0], v: [0, 0, -1], val: 6 },
]
const VERTS = []
for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) VERTS.push([x, y, z])
const EDGES = []
for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) {
  const d = [0, 1, 2].filter((k) => VERTS[i][k] !== VERTS[j][k])
  if (d.length === 1) {
    const fixed = [0, 1, 2].filter((k) => k !== d[0])
    const faces = fixed.map((k) => FACES.findIndex((f) => f.n[k] === VERTS[i][k] && f.n.filter((v) => v).length === 1))
    EDGES.push({ i, j, faces })
  }
}

export const G = [32.5, 60, 87.5]
export const PIPS = { 1: [[1, 1]], 2: [[2, 0], [0, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]] }

// options: R rotation, size = edge length in px, at = [x, y] centre on screen, w stroke, rho fillet radius
export function die({ R, size = 100, at = [0, 0], w = 6, wi = null, rho = null, lw = null, pipR = 8.5, faceVals = null, csc = 3, ls = 1 }) {
  const h = size / 2
  const P = (p) => { const q = app(R, p); return [at[0] + q[0] * h, at[1] - q[1] * h] }
  const vis = FACES.map((f) => app(R, f.n)[2])
  const pts = VERTS.map(P)

  // convex hull (monotone chain), keep vertex ids
  const ids = [...pts.keys()].sort((a, b) => pts[a][0] - pts[b][0] || pts[a][1] - pts[b][1])
  const cross = (o, a, b) => (pts[a][0] - pts[o][0]) * (pts[b][1] - pts[o][1]) - (pts[a][1] - pts[o][1]) * (pts[b][0] - pts[o][0])
  const lower = [], upper = []
  for (const i of ids) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), i) <= 1e-9) lower.pop(); lower.push(i) }
  for (const i of ids.slice().reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), i) <= 1e-9) upper.pop(); upper.push(i) }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1))

  // filleted silhouette
  const rh = rho ?? size * 0.16
  const sil = new Path(), fil = {}
  const n = hull.length
  for (let k = 0; k < n; k++) {
    const A = pts[hull[(k + n - 1) % n]], B = pts[hull[k]], C = pts[hull[(k + 1) % n]]
    const l1 = Math.hypot(A[0] - B[0], A[1] - B[1]), l2 = Math.hypot(C[0] - B[0], C[1] - B[1])
    const u1 = [(A[0] - B[0]) / l1, (A[1] - B[1]) / l1], u2 = [(C[0] - B[0]) / l2, (C[1] - B[1]) / l2]
    const ang = Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1])))
    let rr = rh, t = rr / Math.tan(ang / 2)
    const tmax = Math.min(l1, l2) * 0.45
    if (t > tmax) { t = tmax; rr = t * Math.tan(ang / 2) }
    const bl = Math.hypot(u1[0] + u2[0], u1[1] + u2[1]) || 1
    const bis = [(u1[0] + u2[0]) / bl, (u1[1] + u2[1]) / bl], hh = rr / Math.sin(ang / 2)
    const c = [B[0] + bis[0] * hh, B[1] + bis[1] * hh]
    const p1 = [B[0] + u1[0] * t, B[1] + u1[1] * t], p2 = [B[0] + u2[0] * t, B[1] + u2[1] * t]
    const ma = (p) => (Math.atan2(-(p[1] - c[1]), p[0] - c[0]) * 180) / Math.PI
    const a1 = ma(p1); let dl = ma(p2) - a1
    while (dl > 180) dl -= 360
    while (dl < -180) dl += 360
    if (k === 0) sil.moveTo(...p1); else sil.lineTo(...p1)
    if (rr > 0.05) sil.arc(c[0], c[1], rr, rr, a1, a1 + dl); else sil.lineTo(...p2)
    fil[hull[k]] = { c, rr }
  }
  sil.close()

  // inner edges, trimmed at the fillets
  const inner = new Path()
  const trim = (vi, other) => {
    const B = pts[vi], f = fil[vi]
    if (!f || f.rr <= 0.05) return B
    const O = pts[other], L = Math.hypot(O[0] - B[0], O[1] - B[1]), d = [(O[0] - B[0]) / L, (O[1] - B[1]) / L]
    const m = [B[0] - f.c[0], B[1] - f.c[1]], bq = m[0] * d[0] + m[1] * d[1], cq = m[0] ** 2 + m[1] ** 2 - f.rr ** 2
    const disc = bq * bq - cq
    if (disc < 0) return B
    const t = -bq - Math.sqrt(disc)
    return t > 0 && t < L ? [B[0] + d[0] * t, B[1] + d[1] * t] : B
  }
  for (const e of EDGES) {
    if (vis[e.faces[0]] > 1e-3 && vis[e.faces[1]] > 1e-3) inner.moveTo(...trim(e.i, e.j)).lineTo(...trim(e.j, e.i))
  }

  // face content
  const letters = new Path(), pips = new Path(), accent = new Path()
  FACES.forEach((f, fi) => {
    if (vis[fi] < 0.08) return
    const o = P(f.o), pu = P(f.o.map((v, k) => v + f.u[k])), pv = P(f.o.map((v, k) => v + f.v[k]))
    const m = [(pu[0] - o[0]) / 60, (pu[1] - o[1]) / 60, (pv[0] - o[0]) / 60, (pv[1] - o[1]) / 60, o[0], o[1]]
    const val = faceVals ? faceVals[fi] : f.val
    if (val === csc) {
      // letters grow around their own centres (ls), the pip positions stay
      const R0 = 11.5 * ls
      letters.subs.push(...letterC(32.5, 32.5, R0).transform(m).subs, ...letterC(87.5, 87.5, R0).transform(m).subs)
      accent.subs.push(...letterS(60, 60, 9.8 * ls, R0).transform(m).subs)
    } else {
      for (const [i, j] of PIPS[val]) pips.subs.push(...new Path().arc(G[i], G[j], pipR, pipR, 0, 360, { move: true }).close().transform(m).subs)
    }
  })
  return { sil, inner, letters, accent, pips, w, wi: wi ?? w * 0.8, lw: lw ?? (size / 120) * 6.5 * Math.sqrt(ls) }
}

// SVG markup for one die (no occlusion); colours by class so CSS can theme it
export function dieSVG(d, { fg = 'currentColor', accent = '#EF509C' } = {}) {
  const st = `fill="none" stroke-linecap="round" stroke-linejoin="round"`
  return `<path d="${d.sil.d(2)}" ${st} stroke="${fg}" stroke-width="${d.w}"/>` +
    `<path d="${d.inner.d(2)}" ${st} stroke="${fg}" stroke-width="${d.wi.toFixed(2)}"/>` +
    `<path d="${d.pips.d(2)}" fill="${fg}"/>` +
    `<path d="${d.letters.d(2)}" ${st} stroke="${fg}" stroke-width="${d.lw.toFixed(2)}"/>` +
    `<path d="${d.accent.d(2)}" ${st} stroke="${accent}" stroke-width="${d.lw.toFixed(2)}"/>`
}

// two dice: back die masked by the front die's silhouette plus a gap
export function pairSVG(back, front, { box, fg = 'currentColor', accent = '#EF509C', gap = null, id = 'p' } = {}) {
  const g = gap ?? front.w * 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}">` +
    `<mask id="${id}" maskUnits="userSpaceOnUse" x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}">` +
    `<rect x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}" fill="#fff"/>` +
    `<path d="${front.sil.d(2)}" fill="#000" stroke="#000" stroke-width="${front.w + 2 * g}" stroke-linejoin="round"/></mask>` +
    `<g mask="url(#${id})">${dieSVG(back, { fg, accent })}</g>${dieSVG(front, { fg, accent })}</svg>`
}

// ---------- filled dice (round 3) ----------
// Every visible face is a rounded square in face space, inset so a thin gap separates the faces.
// Pips and letters are cut out (returned as knock paths, used in a mask). shade = light . normal.
const L3 = (() => { const v = [-0.42, 0.78, 0.46], l = Math.hypot(...v); return v.map((x) => x / l) })()
export function dieFill({ R, size = 100, at = [0, 0], inset = 5, cr = 20, pipR = 9.5, faceVals = null, csc = 3, ls = 1 }) {
  const h = size / 2
  const P = (p) => { const q = app(R, p); return [at[0] + q[0] * h, at[1] - q[1] * h] }
  const faces = [], knockS = new Path(), knockF = new Path()
  let lw = 0
  FACES.forEach((f, fi) => {
    const nv = app(R, f.n)
    if (nv[2] < 0.015) return
    const o = P(f.o), pu = P(f.o.map((v, k) => v + f.u[k])), pv = P(f.o.map((v, k) => v + f.v[k]))
    const m = [(pu[0] - o[0]) / 60, (pu[1] - o[1]) / 60, (pv[0] - o[0]) / 60, (pv[1] - o[1]) / 60, o[0], o[1]]
    faces.push({ path: roundedRect(inset, inset, 120 - 2 * inset, 120 - 2 * inset, cr).transform(m), shade: nv[0] * L3[0] + nv[1] * L3[1] + nv[2] * L3[2], z: nv[2] })
    const val = faceVals ? faceVals[fi] : f.val
    if (val === csc) {
      const t = cscThree(ls)
      knockS.subs.push(...t.cs.transform(m).subs, ...t.s.transform(m).subs)
      lw = t.lw * (size / 120)
    } else {
      for (const [i, j] of PIPS[val]) knockF.subs.push(...new Path().arc(G[i], G[j], pipR, pipR, 0, 360, { move: true }).close().transform(m).subs)
    }
  })
  return { faces, knockS, knockF, lw: lw || 7.4 * (size / 120) * Math.sqrt(ls), size }
}

// face colour = base colour, darkened or lightened by the shade (overlay keeps CSS theming possible)
export function shadeOverlay(s) {
  const k = s - 0.62
  return k > 0 ? ['#fff', Math.min(0.3, k * 0.9)] : ['#000', Math.min(0.42, -k * 0.5)]
}

// markup for one filled die: fill colour from `fill` (a colour or "var(...)"), knock-outs via the mask `mid`
export function dieFillSVG(d, { fill = 'currentColor', mid, prec = 2 }) {
  const fs = d.faces.map((f) => {
    const [c, a] = shadeOverlay(f.shade)
    return `<path d="${f.path.d(prec)}"/>` + (a > 0.01 ? `<path d="${f.path.d(prec)}" fill="${c}" fill-opacity="${a.toFixed(3)}"/>` : '')
  }).join('')
  return `<g mask="url(#${mid})" style="fill:${fill}">${fs}</g>`
}
export function knockMask(d, id, box, extra = '', prec = 2) {
  return `<mask id="${id}" maskUnits="userSpaceOnUse" x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}">` +
    `<rect x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}" fill="#fff"/>` +
    `<path d="${d.knockS.d(prec)}" fill="none" stroke="#000" stroke-width="${d.lw.toFixed(2)}" stroke-linecap="butt" stroke-linejoin="miter"/>` +
    `<path d="${d.knockF.d(prec)}" fill="#000"/>${extra}</mask>`
}
// back die hidden behind the front die's faces plus a gap
export function occluder(front, gap, prec = 2) {
  return `<path d="${front.faces.map((f) => f.path.d(prec)).join('')}" fill="#000" stroke="#000" stroke-width="${2 * gap}" stroke-linejoin="round"/>`
}
export function pairFillSVG(back, front, { box, fg = 'currentColor', accent = '#EF509C', gap = 5, id = 'f', prec = 2, svg = true, under = '' }) {
  const inner = knockMask(front, id + 'a', box, '', prec) + knockMask(back, id + 'b', box, occluder(front, gap, prec), prec) +
    under + dieFillSVG(back, { fill: accent, mid: id + 'b', prec }) + dieFillSVG(front, { fill: fg, mid: id + 'a', prec })
  return svg ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}">${inner}</svg>` : inner
}

// ---------- outlined filled dice (round 4) ----------
// Filled faces (shaded, clipped to the rounded silhouette), an outline on the silhouette and on every inner edge,
// pips and letters cut out. glyph3 = C S C outlines in face units (from glyphs-data.js), for the face with value csc.
export function decodePath(e) {
  const p = new Path()
  for (const [cl, st, segs] of e) {
    p.moveTo(...st)
    for (const g of segs) g.length === 2 ? p.lineTo(...g) : p.curveTo([g[0], g[1]], [g[2], g[3]], [g[4], g[5]])
    if (cl) p.close()
  }
  return p
}
export function sixUp(R, vals = [3, 4, 2, 5, 1, 6]) { // move the 6 to the face that points most upwards (the 1 goes opposite)
  const vis = FACES.map((f) => app(R, f.n)[1]), i = vis.indexOf(Math.max(...vis)), j = i ^ 1
  const v = vals.slice(), a = v.indexOf(6), b = v.indexOf(1)
  v[a] = v[i]; v[b] = v[j]; v[i] = 6; v[j] = 1
  return v
}
export function dieOutlined({ R, size = 100, at = [0, 0], w = null, rho = null, glyph3 = null, vals = null, csc = 3, pipR = 9 }) {
  const ww = w ?? size * 0.05
  const d = die({ R, size, at, w: ww, wi: ww, rho, faceVals: vals, csc: -1 })
  const h = size / 2
  const P = (p) => { const q = app(R, p); return [at[0] + q[0] * h, at[1] - q[1] * h] }
  const faces = [], knock = new Path()
  FACES.forEach((f, fi) => {
    const nv = app(R, f.n)
    if (nv[2] < 0.01) return
    const add = (a, b) => a.map((x, k) => x + b[k]), sc = (a, s) => a.map((x) => x * s)
    const c0 = f.o, c1 = add(f.o, sc(f.u, 2)), c2 = add(c1, sc(f.v, 2)), c3 = add(f.o, sc(f.v, 2))
    faces.push({ path: new Path().moveTo(...P(c0)).lineTo(...P(c1)).lineTo(...P(c2)).lineTo(...P(c3)).close(), shade: nv[0] * L3[0] + nv[1] * L3[1] + nv[2] * L3[2] })
    if (nv[2] < 0.06) return
    const o = P(f.o), pu = P(add(f.o, f.u)), pv = P(add(f.o, f.v))
    const m = [(pu[0] - o[0]) / 60, (pu[1] - o[1]) / 60, (pv[0] - o[0]) / 60, (pv[1] - o[1]) / 60, o[0], o[1]]
    const val = vals ? vals[fi] : f.val
    if (val === csc && glyph3) knock.subs.push(...glyph3.transform(m).subs)
    else for (const [i, j] of PIPS[val]) knock.subs.push(...new Path().arc(G[i], G[j], pipR, pipR, 0, 360, { move: true }).close().transform(m).subs)
  })
  return { sil: d.sil, inner: d.inner, faces, knock, w: ww }
}
export function shade4(s) {
  const k = s - 0.6
  return k > 0 ? ['#fff', Math.min(0.24, k * 0.75)] : ['#000', Math.min(0.3, -k * 0.38)]
}
// one die: faces clipped by the silhouette and cut by the mask, then the outline on top
export function dieOutlinedSVG(d, { id, box, fill, line, prec = 2, occl = '' }) {
  const fs = d.faces.map((f) => {
    const [c, a] = shade4(f.shade), pd = f.path.d(prec)
    return `<path d="${pd}"/>` + (a > 0.01 ? `<path d="${pd}" fill="${c}" fill-opacity="${a.toFixed(3)}"/>` : '')
  }).join('')
  const st = `fill="none" stroke-linecap="round" stroke-linejoin="round" style="stroke:${line}"`
  return `<clipPath id="${id}c"><path d="${d.sil.d(prec)}"/></clipPath>` +
    `<mask id="${id}k" maskUnits="userSpaceOnUse" x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}">` +
    `<rect x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}" fill="#fff"/><path d="${d.knock.d(prec)}" fill="#000"/>${occl}</mask>` +
    `<g mask="url(#${id}k)"><g clip-path="url(#${id}c)" style="fill:${fill}">${fs}</g>` +
    `<path d="${d.sil.d(prec)}" ${st} stroke-width="${d.w.toFixed(2)}"/><path d="${d.inner.d(prec)}" ${st} stroke-width="${(d.w * 0.8).toFixed(2)}"/></g>`
}
export function pairOutlinedSVG(back, front, { box, fg, accent, line, gap = 3.5, id = 'o', prec = 2, svg = true, under = '' }) {
  const occl = `<path d="${front.sil.d(prec)}" fill="#000" stroke="#000" stroke-width="${(front.w + 2 * gap).toFixed(2)}" stroke-linejoin="round"/>`
  const inner = under + dieOutlinedSVG(back, { id: id + 'b', box, fill: accent, line, prec, occl }) + dieOutlinedSVG(front, { id: id + 'f', box, fill: fg, line, prec })
  return svg ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}">${inner}</svg>` : inner
}

// Rotation from a drawing: the three edges that leave the nearest corner, as screen vectors (y down):
// to the left top corner, to the right top corner, and straight down. Faces: +x right, +y top, +z left.
export function fitR(eL, eR, eD) {
  const E = [eL, eR, eD], s = Math.sqrt(E.reduce((a, e) => a + e[0] * e[0] + e[1] * e[1], 0) / 2)
  const d3 = E.map(([x, y]) => { const a = x / s, b = -y / s; return [a, b, -Math.sqrt(Math.max(0, 1 - a * a - b * b))] })
  const cols = [d3[0], d3[2], d3[1]].map((v) => v.map((x) => -x)) // +x = -left edge, +y = -down edge, +z = -right edge
  let R = [0, 1, 2].map((i) => cols.map((c) => c[i]))
  for (let k = 0; k < 30; k++) { // nearest rotation: R = (R + R^-T) / 2
    const [[a, b, c], [d, e, f], [g, h, i]] = R, det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
    const C = [[e * i - f * h, -(d * i - f * g), d * h - e * g], [-(b * i - c * h), a * i - c * g, -(a * h - b * g)], [b * f - c * e, -(a * f - c * d), a * e - b * d]]
    R = R.map((r, m) => r.map((x, n) => (x + C[m][n] / det) / 2))
  }
  return R
}
