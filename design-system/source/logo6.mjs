// Round 6 logos = rest poses of the loaders: the single cube (loader A at rest) and the two dice (loader C at rest).
// node logo6.mjs -> ../logo/svg/csc6-{cube,dice}-{light,dark}.svg and -ddu-{light,dark}.svg (the DDU scheme of the site), ../logo/preview/logo-sheet.html, ../logo/affinity/aff6-script.js (Affinity, same geometry)
import fs from 'node:fs'
import { cubeFrame, pairFrame, PAIR, restScene } from './cube5.mjs'

export const THEMES = {
  light: { petrol: '#004E73', teal: '#17A698', line: '#03141B', shadow: '#000000', bg: '#FFFFFF' },
  dark: { petrol: '#2F8DB0', teal: '#5CD6C9', line: '#E6EDF3', shadow: '#E6EDF3', bg: '#0D1117' },
  // the DDU scheme of the site (decision 8.209): pink in light, blue in dark; `petrol` is the colour of the
  // faces with C, `teal` that of the faces with S or 6, as the renderer names them
  'ddu-light': { petrol: '#B8195F', teal: '#EF509C', line: '#03141B', shadow: '#000000', bg: '#FFFFFF' },
  'ddu-dark': { petrol: '#4080FF', teal: '#002CFF', line: '#E6EDF3', shadow: '#E6EDF3', bg: '#0D1117' },
}
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const mix = (base, over, a) => hex(base).map((v, k) => Math.round(v * (1 - a) + over[k] * a))
const r1 = (v) => Math.round(v * 10) / 10

// SVG path data (absolute M L C Z) -> [closed, start, segs] subpaths, as the Affinity script reads them
function enc(d) {
  const tk = d.match(/[MLCZ]|-?\d*\.?\d+(?:e-?\d+)?/gi), out = []
  let cur = null, cmd = null, i = 0
  const num = () => +tk[i++]
  while (i < tk.length) {
    if (/[MLCZ]/i.test(tk[i])) cmd = tk[i++].toUpperCase()
    if (cmd === 'M') { cur = [0, [r1(num()), r1(num())], []]; out.push(cur); cmd = 'L' }
    else if (cmd === 'L') cur[2].push([r1(num()), r1(num())])
    else if (cmd === 'C') cur[2].push([num(), num(), num(), num(), num(), num()].map(r1))
    else if (cmd === 'Z') { cur[0] = 1; cmd = null }
  }
  return out
}
const ellipse = (cx, cy, rx, ry) => { const K = 0.5523
  return [[1, [cx + rx, cy].map(r1), [[cx + rx, cy + ry * K, cx + rx * K, cy + ry, cx, cy + ry], [cx - rx * K, cy + ry, cx - rx, cy + ry * K, cx - rx, cy],
    [cx - rx, cy - ry * K, cx - rx * K, cy - ry, cx, cy - ry], [cx + rx * K, cy - ry, cx + rx, cy - ry * K, cx + rx, cy]].map((s) => s.map(r1))]] }

function bounds(scene) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
  const add = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  for (const c of scene.cubes) for (const s of c.sil.subs) for (const p of [s.start, ...s.segs.map((g) => g.p)]) { add(p[0] - c.w, p[1] - c.w); add(p[0] + c.w, p[1] + c.w) }
  for (const s of scene.shadows) { add(s.cx - s.rx, s.cy - s.ry); add(s.cx + s.rx, s.cy + s.ry) }
  const m = 4
  return [x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m].map(Math.round)
}

const LOGOS = { cube: restScene('tumble'), dice: restScene('pair') }
const BOX = { cube: bounds(LOGOS.cube), dice: bounds(LOGOS.dice) }

// static SVG: the loader frame at rest with the CSS variables resolved
const resolve = (svg, T) => svg.replace(/var\(--csc-(petrol|teal|line|shadow),#[0-9A-Fa-f]+\)/g, (_, k) => T[k])
export function logoSVG(kind, th) {
  const T = THEMES[th], box = BOX[kind], id = `l${kind[0]}${th.startsWith('ddu-') ? 'u' + th[4] : th[0]}`
  const body = kind === 'cube' ? cubeFrame('tumble', 0, id, box).svg : pairFrame(PAIR.intro, id, box)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}">${resolve(body, T)}</svg>`
}

if (process.argv[1] && process.argv[1].endsWith('logo6.mjs')) {
  for (const kind of ['cube', 'dice']) for (const th of Object.keys(THEMES)) fs.writeFileSync(`../logo/svg/csc6-${kind}-${th}.svg`, logoSVG(kind, th) + '\n')

  // sheet: light and dark, the two logos large, plus small sizes
  const row = (th) => `<div class="band" style="background:${THEMES[th].bg};color:${THEMES[th].line}">
    <img src="../svg/csc6-dice-${th}.svg" style="height:300px"><img src="../svg/csc6-cube-${th}.svg" style="height:220px">
    <div class="small">${[24, 32, 48, 64].map((h) => `<img src="../svg/csc6-cube-${th}.svg" style="height:${h}px">`).join('')}
    ${[48, 72].map((h) => `<img src="../svg/csc6-dice-${th}.svg" style="height:${h}px">`).join('')}</div>
    <div class="lock"><img src="../svg/csc6-cube-${th}.svg" style="height:84px"><b>Catalog of<br>Second Chances</b></div></div>`
  fs.writeFileSync('../logo/preview/logo-sheet.html', `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:SM;src:url(../../fonts/SpaceMono-Bold.ttf)}body{margin:0;font:13px system-ui}
.band{display:flex;align-items:center;gap:48px;padding:28px 40px;flex-wrap:wrap}.small{display:flex;align-items:end;gap:18px}
.lock{display:flex;align-items:center;gap:16px}.lock b{font:700 26px/1.1 SM}</style>${row('light')}${row('dark')}`)

  // Affinity data: per theme, the shapes in drawing order, colours already mixed (the CSC colours only)
  const data = { box: BOX, themes: {} }
  for (const [th, T] of Object.entries(THEMES).filter(([name]) => !name.startsWith('ddu-'))) {
    const bg = hex(T.bg), shadowRGB = hex(T.shadow), white = [255, 255, 255], black = [0, 0, 0]
    data.themes[th] = { bg, line: hex(T.line), logos: {} }
    for (const [kind, sc] of Object.entries(LOGOS)) {
      data.themes[th].logos[kind] = {
        shadows: sc.shadows.map((s) => ({ p: ellipse(s.cx, s.cy, s.rx, s.ry), c: mix(T.bg, shadowRGB, s.op) })),
        gap: sc.gap,
        cubes: sc.cubes.map((c) => ({
          faces: c.faces.map((f) => ({ p: enc(f.d), c: mix(T[f.role], f.oc === '#fff' ? white : black, f.oa) })),
          knock: enc(c.knock), sil: enc(c.sil.d(1)), inner: enc(c.inner.d(1)), w: r1(c.w), wi: r1(c.w * 0.72),
        })),
      }
    }
  }
  const tpl = fs.readFileSync('aff6-template.js', 'utf8')
  fs.writeFileSync('../logo/affinity/aff6-script.js', tpl.replace('/*DATA*/', JSON.stringify(data)))
  console.log('boxes', JSON.stringify(BOX), 'script', fs.statSync('../logo/affinity/aff6-script.js').size)
}
