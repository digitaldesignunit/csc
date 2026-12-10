// CSC logo geometry (untracked prototype). All shapes are cubic Bezier paths in absolute
// coordinates (y down), so SVG and the Affinity script share exactly the same curves.
// Angles in degrees, math convention (counterclockwise on screen), point = (cx + rx cos t, cy - ry sin t).

const rad = (d) => (d * Math.PI) / 180

export class Path {
  constructor() { this.subs = [] }
  moveTo(x, y) { this.cur = { start: [x, y], segs: [], closed: false }; this.subs.push(this.cur); this.pt = [x, y]; return this }
  lineTo(x, y) { this.cur.segs.push({ t: 'L', p: [x, y] }); this.pt = [x, y]; return this }
  curveTo(c1, c2, p) { this.cur.segs.push({ t: 'C', c1, c2, p }); this.pt = p; return this }
  // elliptical arc from t1 to t2; moves to the start point if there is no current subpath
  arc(cx, cy, rx, ry, t1, t2, { move = false } = {}) {
    const P = (t) => [cx + rx * Math.cos(rad(t)), cy - ry * Math.sin(rad(t))]
    const D = (t) => [-rx * Math.sin(rad(t)), -ry * Math.cos(rad(t))]
    if (move || !this.cur) this.moveTo(...P(t1))
    else if (dist(this.pt, P(t1)) > 1e-6) this.lineTo(...P(t1))
    const n = Math.max(1, Math.ceil(Math.abs(t2 - t1) / 90 - 1e-9))
    const d = (t2 - t1) / n
    for (let i = 0; i < n; i++) {
      const a = t1 + i * d, b = a + d
      const k = (4 / 3) * Math.tan(rad(b - a) / 4)
      const p0 = P(a), p3 = P(b), da = D(a), db = D(b)
      this.curveTo([p0[0] + k * da[0], p0[1] + k * da[1]], [p3[0] - k * db[0], p3[1] - k * db[1]], p3)
    }
    return this
  }
  close() { this.cur.closed = true; return this }
  transform(m) { // m = [a, b, c, d, e, f] like SVG matrix
    const T = ([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
    const out = new Path()
    for (const s of this.subs) {
      out.subs.push({ start: T(s.start), closed: s.closed,
        segs: s.segs.map((g) => g.t === 'L' ? { t: 'L', p: T(g.p) } : { t: 'C', c1: T(g.c1), c2: T(g.c2), p: T(g.p) }) })
    }
    return out
  }
  d(prec = 3) {
    const f = (v) => +v.toFixed(prec)
    const q = (p) => `${f(p[0])} ${f(p[1])}`
    return this.subs.map((s) => `M${q(s.start)}` + s.segs.map((g) => g.t === 'L' ? `L${q(g.p)}` : `C${q(g.c1)} ${q(g.c2)} ${q(g.p)}`).join('') + (s.closed ? 'Z' : '')).join('')
  }
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

export function roundedRect(x, y, w, h, r) {
  return new Path()
    .moveTo(x + r, y).lineTo(x + w - r, y)
    .arc(x + w - r, y + r, r, r, 90, 0)
    .lineTo(x + w, y + h - r)
    .arc(x + w - r, y + h - r, r, r, 0, -90)
    .lineTo(x + r, y + h)
    .arc(x + r, y + h - r, r, r, 270, 180)
    .lineTo(x, y + r)
    .arc(x + r, y + r, r, r, 180, 90)
    .close()
}

// closed polygon with every corner filleted by radius rho
export function roundedPolygon(V, rho) {
  const p = new Path()
  const n = V.length
  for (let i = 0; i < n; i++) {
    const A = V[(i + n - 1) % n], B = V[i], C = V[(i + 1) % n]
    const u1 = norm([A[0] - B[0], A[1] - B[1]]), u2 = norm([C[0] - B[0], C[1] - B[1]])
    const ang = Math.acos(u1[0] * u2[0] + u1[1] * u2[1])
    const t = rho / Math.tan(ang / 2)
    const bis = norm([u1[0] + u2[0], u1[1] + u2[1]])
    const h = rho / Math.sin(ang / 2)
    const c = [B[0] + bis[0] * h, B[1] + bis[1] * h]
    const p1 = [B[0] + u1[0] * t, B[1] + u1[1] * t], p2 = [B[0] + u2[0] * t, B[1] + u2[1] * t]
    const a1 = mathAngle(c, p1)
    let a2 = mathAngle(c, p2)
    let dlt = a2 - a1
    while (dlt > 180) dlt -= 360
    while (dlt < -180) dlt += 360
    if (i === 0) p.moveTo(...p1)
    else p.lineTo(...p1)
    p.arc(c[0], c[1], rho, rho, a1, a1 + dlt)
  }
  return p.close()
}

const norm = (v) => { const l = Math.hypot(v[0], v[1]); return [v[0] / l, v[1] / l] }
const mathAngle = (c, p) => (Math.atan2(-(p[1] - c[1]), p[0] - c[0]) * 180) / Math.PI

// Letter C: circle of radius r, opening to the right with half gap angle g
export function letterC(cx, cy, r, g = 48) {
  return new Path().arc(cx, cy, r, r, g, 360 - g, { move: true })
}

// Letter S: two stacked ellipses (half height h, half width a), joined at a horizontal spine
// through the centre; terminal angle tt above the horizontal on the top right (rotational symmetry).
export function letterS(cx, cy, a, h, tt = 22) {
  const k = h / 2
  return new Path()
    .arc(cx, cy - k, a, k, tt, 270, { move: true })
    .arc(cx, cy + k, a, k, 90, -180 + tt)
}

export function concat(...paths) {
  const out = new Path()
  for (const p of paths) out.subs.push(...p.subs)
  return out
}

// ---------- digital type (round 3): squarish curves like Titillium / the DDU letters ----------
// Centre lines for a stroke with butt caps. hw, hh = half width and half height of the centre line,
// r = corner radius. The terminals end flat (vertical cut), which reads "digital" next to round pips.
export function letterCd(cx, cy, hw, hh, r) {
  const x0 = cx - hw, x1 = cx + hw, y0 = cy - hh, y1 = cy + hh
  return new Path().moveTo(x1, y0)
    .arc(x0 + r, y0 + r, r, r, 90, 180)
    .arc(x0 + r, y1 - r, r, r, 180, 270)
    .lineTo(x1, y1)
}
// S: two stacked squarish bowls, corner radius r (at most hh / 2), joined by a horizontal spine at cy
export function letterSd(cx, cy, hw, hh, r) {
  const x0 = cx - hw, x1 = cx + hw, y0 = cy - hh, y1 = cy + hh
  r = Math.min(r, hh / 2)
  return new Path().moveTo(x1, y0)
    .arc(x0 + r, y0 + r, r, r, 90, 180)
    .arc(x0 + r, cy - r, r, r, 180, 270)
    .arc(x1 - r, cy + r, r, r, 90, 0)
    .arc(x1 - r, y1 - r, r, r, 0, -90)
    .lineTo(x0, y1)
}

// C S C on the diagonal of a 120 x 120 die face (the "three"), digital type; k scales each letter
// around its own centre. Returns { cs: both C, s: the S } as centre lines.
export const DIGITAL = { step: 27.5, hw: 9.6, hh: 12, rc: 6.8, rs: 5.6, lw: 7.4 }
export function cscThree(k = 1, g = DIGITAL) {
  const a = 60 - g.step, b = 60 + g.step
  return {
    cs: concat(letterCd(a, a, g.hw * k, g.hh * k, g.rc * k), letterCd(b, b, g.hw * k, g.hh * k, g.rc * k)),
    s: letterSd(60, 60, g.hw * k, g.hh * k, g.rs * k),
    lw: g.lw * Math.sqrt(k),
  }
}
