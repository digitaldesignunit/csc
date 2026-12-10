// Minimal TrueType reader: glyph outlines (glyf, simple glyphs) as cubic Path objects. No dependencies.
// glyph(font, ch) -> { path (font units, y up), adv }; place(...) maps it into a box, y down.
import fs from 'node:fs'
import { Path } from './geom.mjs'

export function loadTTF(file) {
  const b = fs.readFileSync(file), u16 = (o) => b.readUInt16BE(o), i16 = (o) => b.readInt16BE(o), u32 = (o) => b.readUInt32BE(o)
  const n = u16(4), T = {}
  for (let i = 0; i < n; i++) { const o = 12 + 16 * i; T[b.toString('latin1', o, o + 4)] = u32(o + 8) }
  const upm = u16(T.head + 18), locFmt = i16(T.head + 50), numH = u16(T.hhea + 34)
  // cmap: format 4, platform 3 encoding 1
  let sub = 0
  for (let i = 0; i < u16(T.cmap + 2); i++) { const o = T.cmap + 4 + 8 * i; if (u16(o) === 3 && u16(o + 2) === 1) sub = T.cmap + u32(o + 4) }
  const segX2 = u16(sub + 6), ends = sub + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2
  const gid = (c) => {
    for (let s = 0; s < segX2 / 2; s++) {
      if (c > u16(ends + 2 * s)) continue
      if (c < u16(starts + 2 * s)) return 0
      const ro = u16(ranges + 2 * s)
      if (!ro) return (c + i16(deltas + 2 * s)) & 0xffff
      const g = u16(ranges + 2 * s + ro + 2 * (c - u16(starts + 2 * s)))
      return g ? (g + i16(deltas + 2 * s)) & 0xffff : 0
    }
    return 0
  }
  const loca = (g) => locFmt ? u32(T.loca + 4 * g) : 2 * u16(T.loca + 2 * g)
  const adv = (g) => u16(T.hmtx + 4 * Math.min(g, numH - 1))
  return { b, T, upm, gid, loca, adv, u16, i16 }
}

export function glyph(F, ch) {
  const g = F.gid(ch.codePointAt(0)), o = F.T.glyf + F.loca(g), { b, u16, i16 } = F
  const nc = i16(o)
  if (nc < 0) throw new Error('composite glyph ' + ch)
  const endPts = [...Array(nc)].map((_, i) => u16(o + 10 + 2 * i)), np = endPts[nc - 1] + 1
  let p = o + 10 + 2 * nc; p += 2 + u16(p)
  const flags = []
  while (flags.length < np) { const f = b[p++]; flags.push(f); if (f & 8) { let r = b[p++]; while (r--) flags.push(f) } }
  const xs = [], ys = []
  let v = 0
  for (const f of flags) { if (f & 2) { const d = b[p++]; v += f & 16 ? d : -d } else if (!(f & 16)) { v += i16(p); p += 2 } xs.push(v) }
  v = 0
  for (const f of flags) { if (f & 4) { const d = b[p++]; v += f & 32 ? d : -d } else if (!(f & 32)) { v += i16(p); p += 2 } ys.push(v) }
  const path = new Path()
  let s = 0
  for (const e of endPts) {
    const pts = []
    for (let i = s; i <= e; i++) pts.push({ x: xs[i], y: ys[i], on: !!(flags[i] & 1) })
    s = e + 1
    // expand implied on-curve points between two off-curve points
    const q = []
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], c = pts[(i + 1) % pts.length]
      q.push(a)
      if (!a.on && !c.on) q.push({ x: (a.x + c.x) / 2, y: (a.y + c.y) / 2, on: true })
    }
    let k = q.findIndex((t) => t.on)
    const seq = q.slice(k).concat(q.slice(0, k))
    path.moveTo(seq[0].x, seq[0].y)
    let cur = seq[0]
    for (let i = 1; i <= seq.length; i++) {
      const t = seq[i % seq.length]
      if (t.on) { path.lineTo(t.x, t.y); cur = t }
      else {
        const e2 = seq[(i + 1) % seq.length]
        path.curveTo([cur.x + (2 / 3) * (t.x - cur.x), cur.y + (2 / 3) * (t.y - cur.y)], [e2.x + (2 / 3) * (t.x - e2.x), e2.y + (2 / 3) * (t.y - e2.y)], [e2.x, e2.y])
        cur = e2; i++
      }
    }
    path.close()
  }
  return { path, adv: F.adv(F.gid(ch.codePointAt(0))) }
}

// bounds of on-curve and control points (good enough for centring glyphs)
export function bounds(p) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
  for (const s of p.subs) for (const q of [s.start, ...s.segs.flatMap((g) => g.t === 'L' ? [g.p] : [g.c1, g.c2, g.p])]) {
    x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1])
  }
  return [x0, y0, x1, y1]
}
// glyph centred at (cx, cy), cap height scaled to h, y flipped (y down)
export function placeGlyph(F, ch, cx, cy, h, capH) {
  const { path } = glyph(F, ch)
  const k = h / capH, [x0, , x1] = bounds(path)
  return path.transform([k, 0, 0, -k, cx - k * (x0 + x1) / 2, cy + k * capH / 2])
}
