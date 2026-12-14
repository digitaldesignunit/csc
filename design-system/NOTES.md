# Notes --- how the logo and loaders are built

## Geometry

- Every shape is a cubic Bezier path (`source/geom.mjs`, y down). Transforms are baked into the points.
- A die is an orthographic projection of a rotated cube (`source/dice3d.mjs`).
  - The face order is `[+z, -z, +x, -x, +y, -y]`.
  - The silhouette is the convex hull of the corners, with filleted corners. Inner edges are trimmed at the fillets.
  - A face is visible when its normal has `z > 0`. Cut-outs are skipped on faces at a grazing angle (`z < 0.06`).
- `cubeSpec` (in `cube5.mjs`) decides the face content.
  - `letters`: C, S, C on the three faces that meet at the visible corner, with S on the face that points most up.
    The pips 6, 5, 2 go on the opposite faces.
  - `pips`: the 6 on the face that points most up, 5 and 2 beside it, letters opposite.
  - Each face's content is turned in 90-degree steps so it stands upright in the rest pose.
- The two-dice poses come from `fitR`. It takes the three edges that leave the nearest corner of a drawn die
  (left-top, right-top and down, as screen vectors) and returns the nearest rotation. Front die:
  `fitR([-175,-165],[240,-50],[-40,260])`, size 100, at (0, 0). Back die: `fitR([-210,-60],[150,-130],[50,210])`,
  size 86, at (83, -83).
- Loader A's rest pose is the isometric view `Rx(35.264) Ry(-45)` of a cube resting on a face.

## Rendering (SVG)

- The faces are clipped by the silhouette. A mask cuts out the letters and pips (they show the background).
- Outline: the silhouette stroke, width = 6 % of the edge. Inner edges: 72 % of that.
- The back die is masked by the front die's silhouette, stroked at width `w + 2 * 3.5`. This leaves a clean gap.
- The shadows are masked by every cube silhouette, so they never show through the cut-outs.
- Shading: a light vector `[-0.42, 0.78, 0.46]`. Faces brighter than 0.6 get white at up to 24 %; darker faces get
  black at up to 30 %.

## Motion

- **A tumble:** keyframes 0 / 16 / 32 / 48 / 64 % of 2.6 s with rotateX -90, -180, -270, -360 and rotateY 0, 90, 90,
  360, eased with `cubic-bezier(.45,0,.3,1.25)`. Each quarter turn has a hop (up: `(.2,.7,.4,1)`, down:
  `(.6,0,.8,.3)`). The cube's height is the hop plus its support height, so no corner sinks into the ground.
- **B corner bounce:** orientation `Rx(a) Rz(c)`; keyframes at 0, 560, 1060, 1620 and 2120 ms. The corner poses are
  found numerically: the vertex points straight down, support = sqrt 3. Hops of 0.55 (to a corner) and 0.4 (off it)
  edge lengths, a small settle hop, then rest until 2.7 s.
- **C two dice:** a 980 ms intro (fall, bounce, settle; front die first, back die 70 ms later), then a hop every 1.7 s.
  Each die turns a full 360 degrees about its own axis per hop.

## Affinity

- Scripts cannot save, read files or load fonts from disk. The data is inlined in the script; the maintainer saves.
- Clipping: `DocumentCommand.createMoveNodes(Selection.create(doc, faces), outline, NodeMoveType.Inside,
  NodeChildType.Main)`. The outline path is stroked and has no fill; its stroke draws on top of the clipped faces.
- Add all nodes in one `AddChildNodesCommandBuilder`, key `cmd.newNodes` by `userDescription`, then run the moves.
- The cut-outs are filled with the background colour, not real holes. For a transparent export, subtract them in
  Affinity (boolean) or use the SVGs.

## Derived files (done in 0.6.4.8)

- `src/frontend/scripts/build-logo-assets.mjs` (node, run in `src/frontend`) imports `source/` and writes the site's
  files: `public/logo/csc-{dice,cube}-{light,dark}.svg`; `public/logo/csc-mail-{light,dark}.png` (mail header,
  transparent ground, 2x); `app/favicon.ico` (16 / 32 / 48), `app/icon.png` (192), `app/apple-icon.png` (180);
  `app/opengraph-image.png` and `app/twitter-image.png` (1200 x 630, with `.alt.txt`); and a byte-identical copy of
  `loader/csc-dice-loader.js` in `lib/vendor/` (a test compares them).
- Since 0.6.4.9 also `public/logo/csc-{dice,cube}-ddu-{light,dark}.svg` for the DDU scheme. The fixed files above
  (mail, icons, link preview) are drawn from the themes `ddu-light` and `ddu-dark`.

## Themes (since 0.6.4.9)

- `THEMES` in `source/logo6.mjs` holds four colour sets: `light`, `dark` (CSC, petrol and teal) and `ddu-light`,
  `ddu-dark` (the DDU scheme). `petrol` is the colour of the faces with C, `teal` of the faces with S or 6. Shapes,
  shading and motion are the same for all four.
- The Affinity export skips the `ddu-` themes.
- On the site the loader reads its colours from CSS variables set per scheme in `app/globals.css`; the logo component
  `CscLogo.tsx` picks one of four files with the variants `dark:` and `csc:` (the attribute `data-scheme="csc"` on
  `<html>`).
- PNGs are rendered with `sharp` (installed with Next.js), not headless Edge.
- The name in the mail header and the link preview is drawn from the glyph outlines of `fonts/Inter-Bold.ttf`
  (`source/ttf.mjs`), so no font is needed to show them; `CSC_INTER_TTF` points the script at another file. On the
  site the name is real text in Inter.

## Headless Edge

`source/shot.sh page.html out.png W H` makes a fresh profile for each run and retries. One reused profile got locked
and silently wrote no file. Always check that the PNG exists.
