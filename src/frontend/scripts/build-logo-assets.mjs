// Derives the site's logo files from the design system (release 0.6.4.8, item f).
//
//   node scripts/build-logo-assets.mjs        (from src/frontend, node 20 or later)
//
// Source: ../../design-system/source (the renderer and the glyph reader). Nothing here changes the mark
// or the motion: the logos are the rest poses of the loaders (`restScene`). The two pictures that carry
// the name (the mail header and the link preview) set it from the glyph outlines of Inter Bold, the font of
// the site, so no font is needed to show them; on the site itself the name is real text. The outlines come
// from design-system/fonts/Inter-Bold.ttf (Inter 4.000, OFL; the static instance of the variable font made
// with `fontTools.varLib.instancer InterVariable.ttf wght=700 opsz=14 --update-name-table`); set CSC_INTER_TTF
// to use another file. Without a readable font those two pictures are left as they are. The PNGs are rendered with sharp, which Next.js already installs; it is only used here,
// never by the app.
//
// Writes (all ASCII, deterministic):
//   public/logo/csc-{dice,cube}-{light,dark}.svg                 the two-dice logo and the simple logo (scheme CSC)
//   public/logo/csc-{dice,cube}-ddu-{light,dark}.svg             the same in pink and blue (scheme DDU, decision 8.209)
//   The files below cannot follow the choice of a device: they take the default scheme, DDU.
//   public/logo/csc-mail-{light,dark}.png                        the mail header, transparent ground, 2x (needs Inter)
//   app/favicon.ico, app/icon.png, app/apple-icon.png            favicon 16/32/48, icon 192, apple 180
//   app/opengraph-image.png, app/twitter-image.png (+ .alt.txt)  1200 x 630 link preview (needs Inter)
//   lib/vendor/csc-dice-loader.js (+ .d.ts)                      the loader element, copied byte for byte
//                                                                (imported by components/brand/DiceLoader.tsx:
//                                                                the CSP lets no <script src> without the nonce run)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const ds = path.resolve(root, '..', '..', 'design-system')
const { logoSVG, THEMES } = await import(new URL(`file:///${ds.replace(/\\/g, '/')}/source/logo6.mjs`))
const { restScene, cubeFrame } = await import(new URL(`file:///${ds.replace(/\\/g, '/')}/source/cube5.mjs`))
const { loadTTF, glyph } = await import(new URL(`file:///${ds.replace(/\\/g, '/')}/source/ttf.mjs`))
const { Path } = await import(new URL(`file:///${ds.replace(/\\/g, '/')}/source/geom.mjs`))
const sharp = createRequire(import.meta.url)('sharp')

const interPath = process.env.CSC_INTER_TTF || path.join(ds, 'fonts', 'Inter-Bold.ttf')
const font = fs.existsSync(interPath) ? loadTTF(interPath) : null
const CAP = font ? (() => {
  const g = glyph(font, 'H').path
  let y0 = 1e9, y1 = -1e9
  for (const s of g.subs) for (const p of [s.start, ...s.segs.map((q) => q.p)]) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]) }
  return y1 - y0
})() : 0

/** One line of text as one path in the colour `fill`; (x, baseline) is the left end of the baseline. */
function textPath(str, x, baseline, em, fill) {
  const k = em / font.upm
  const all = new Path()
  let pen = x
  for (const ch of str) {
    if (ch !== ' ') {
      const { path: gp, adv } = glyph(font, ch)
      const t = gp.transform([k, 0, 0, -k, pen, baseline])
      for (const s of t.subs) all.subs.push(s)
      pen += adv * k
    } else {
      pen += font.adv(font.gid(32)) * k
    }
  }
  return `<path d="${all.d(2)}" fill="${fill}"/>`
}
const advance = (str, em) => [...str].reduce((w, ch) => w + font.adv(font.gid(ch.codePointAt(0))) * em / font.upm, 0)
const capHeight = (em) => CAP * em / font.upm

const viewBoxOf = (svg) => svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number)
const inner = (svg) => svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')
/** The logo svg placed in a box (x, y, h): returns [markup, width]. */
function place(svg, x, y, h) {
  const [, , w, hh] = viewBoxOf(svg)
  const width = (w * h) / hh
  return [`<svg x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${width.toFixed(2)}" height="${h.toFixed(2)}" viewBox="${viewBoxOf(svg).join(' ')}">${inner(svg)}</svg>`, width]
}
const wrap = (w, h, body, bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(2)} ${h.toFixed(2)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}">${bg ? `<rect width="100%" height="100%" fill="${bg}"/>` : ''}${body}</svg>`

const LINES = ['Catalog of', 'Second Chances']

/** The name in two lines (Inter Bold), the block centred on cy, its left end at x: [markup, width]. */
function nameLines(x, cy, em, fill) {
  const lh = 1.15 * em, cap = capHeight(em)
  const w = Math.max(...LINES.map((l) => advance(l, em)))
  return [LINES.map((l, i) => textPath(l, x, cy + (i - 0.5) * lh + cap / 2, em, fill)).join(''), w]
}

/** The simple logo without its ground shadow, cropped square for the small icons. */
function iconSVG(theme, padding, bg) {
  const T = THEMES[theme]
  const sc = restScene('tumble'), c = sc.cubes[0]
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
  for (const s of c.sil.subs) for (const p of [s.start, ...s.segs.map((g) => g.p)]) {
    x0 = Math.min(x0, p[0] - c.w); x1 = Math.max(x1, p[0] + c.w); y0 = Math.min(y0, p[1] - c.w); y1 = Math.max(y1, p[1] + c.w)
  }
  const side = Math.max(x1 - x0, y1 - y0) * (1 + 2 * padding), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
  const box = [cx - side / 2, cy - side / 2, side, side].map((v) => +v.toFixed(2))
  const raw = cubeFrame('tumble', 0, 'ic', box).svg
    .replace(/<mask id="ics"[^>]*>.*?<\/mask><g mask="url\(#ics\)">.*?<\/g>/s, '')
    .replace(/var\(--csc-(petrol|teal|line|shadow),#[0-9A-Fa-f]+\)/g, (_, k) => T[k])
  if (raw.includes('ellipse')) throw new Error('shadow not removed')
  // the letters and pips are cut-outs: on a dark browser tab they would show the tab, so the
  // silhouette is filled with the light ground behind them (the shape of the cube stays transparent around)
  const fill = `<path d="${c.sil.d(1)}" fill="${THEMES.light.bg}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}">${bg ? `<rect x="${box[0]}" y="${box[1]}" width="${side}" height="${side}" fill="${bg}"/>` : ''}${fill}${raw}</svg>`
}

function ico(images) { // PNG payloads in an ICO container
  const head = Buffer.alloc(6)
  head.writeUInt16LE(1, 2); head.writeUInt16LE(images.length, 4)
  let offset = 6 + 16 * images.length
  const dir = images.map(({ size, png }) => {
    const e = Buffer.alloc(16)
    e[0] = size; e[1] = size; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6)
    e.writeUInt32LE(png.length, 8); e.writeUInt32LE(offset, 12); offset += png.length
    return e
  })
  return Buffer.concat([head, ...dir, ...images.map((i) => i.png)])
}
const png = (svg, w, h, bg) => sharp(Buffer.from(svg), { density: 300 }).resize(w, h, { fit: 'contain', background: bg ?? { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 9 }).toBuffer()

const out = (...p) => path.join(root, ...p)
const write = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data) }

for (const theme of Object.keys(THEMES)) {
  for (const kind of ['dice', 'cube']) write(out('public', 'logo', `csc-${kind}-${theme}.svg`), logoSVG(kind, theme) + '\n')
}

if (font) { // the mail header: two PNGs on a transparent ground, the logo in its light colours and in its dark
  // ones. The mail shows the light one and swaps in the dark one in the same `prefers-color-scheme: dark`
  // block that darkens the card (base.html.j2). Drawn at twice the size they are shown: the width and
  // height attributes of base.html.j2 are half of this.
  const H = 96, padY = 4, h = H - 2 * padY, em = 28, gap = 18
  for (const theme of ['light', 'dark']) {
    const T = THEMES[`ddu-${theme}`]
    const [mark, mw] = place(logoSVG('dice', `ddu-${theme}`), 0, padY, h)
    const [text, tw] = nameLines(mw + gap, H / 2, em, T.line)
    const W = 2 * Math.ceil((mw + gap + tw) / 2)
    write(out('public', 'logo', `csc-mail-${theme}.png`), await png(wrap(W, H, mark + text), W, H))
    console.log(`csc-mail-${theme}.png ${W} x ${H}: show it at width="${W / 2}" height="${H / 2}"`)
  }
} else console.log(`no font at ${interPath}: the mail header PNGs and the link preview images are left as they are`)

// small icons: the simple logo, no shadow, the light DDU colours on a transparent ground
const small = iconSVG('ddu-light', 0.04)
write(out('app', 'favicon.ico'), ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, png: await png(small, size, size) })))))
write(out('app', 'icon.png'), await png(iconSVG('ddu-light', 0.06), 192, 192))
// the app icon of iOS is opaque: the white of the light theme behind it, a little air around the mark
write(out('app', 'apple-icon.png'), await png(iconSVG('ddu-light', 0.16, '#FFFFFF'), 180, 180, '#FFFFFF'))

// Open Graph: the two-dice logo and the name in two lines, on the light ground
if (font) {
  const T = THEMES['ddu-light'], W = 1200, H = 630
  const [mark, mw] = place(logoSVG('dice', 'ddu-light'), 0, 0, 330)
  const em = 76, gap = 56
  const tw = Math.max(...LINES.map((l) => advance(l, em)))
  const x0 = (W - (mw + gap + tw)) / 2, y0 = (H - 330) / 2
  const [text] = nameLines(x0 + mw + gap, H / 2, em, T.line)
  const svg = wrap(W, H, `<g transform="translate(${x0.toFixed(2)} ${y0.toFixed(2)})">${mark}</g>` + text, T.bg)
  const buf = await png(svg, W, H, { r: 255, g: 255, b: 255, alpha: 1 })
  write(out('app', 'opengraph-image.png'), buf)
  write(out('app', 'twitter-image.png'), buf)
  write(out('app', 'opengraph-image.alt.txt'), 'The logo of the Catalog of Second Chances: two dice and the name.')
  write(out('app', 'twitter-image.alt.txt'), 'The logo of the Catalog of Second Chances: two dice and the name.')
}

{ // the loader element: byte for byte the same file (lib/vendor/csc-dice-loader.test.ts compares them);
  // the .d.ts makes it importable as a module for tsc, eslint ignores lib/vendor
  fs.mkdirSync(out('lib', 'vendor'), { recursive: true })
  fs.copyFileSync(path.join(ds, 'loader', 'csc-dice-loader.js'), out('lib', 'vendor', 'csc-dice-loader.js'))
  write(out('lib', 'vendor', 'csc-dice-loader.d.ts'), '// The dice loader element (design-system/loader), copied by scripts/build-logo-assets.mjs; it defines <csc-dice-loader> and exports nothing.\nexport {}\n')
}
console.log('logo assets written')
