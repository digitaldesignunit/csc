# CSC design system

The final CSC logo and the dice loaders. Every logo and loader is made from one renderer
(`source/cube5.mjs`). The logos are the rest poses of the loaders.

## Folders

| Folder | Contents |
| --- | --- |
| `logo/` | Affinity files (`261210_CSC_Logo_Iterations_V6.af` is the latest), final SVGs, previews, the Affinity build script |
| `logo/svg/` | `csc6-dice-{light,dark}.svg` (two-dice logo), `csc6-cube-{light,dark}.svg` (simple logo); `-ddu-{light,dark}` of each for the DDU scheme |
| `logo/preview/` | `logo-sheet.html` / `.png`: both logos, light and dark, small sizes, the lockup with the wordmark |
| `logo/affinity/` | `aff6-script.js`: rebuilds both logos in Affinity from the same geometry (run it with the Affinity MCP) |
| `loader/` | `csc-dice-loader.js` (the custom element), `index.html` (demo page), `filmstrip5.html` (frozen frames) |
| `loader/preview/` | `loader-filmstrip.png`, `loader-page.png` |
| `icons/` | `grasshopper.svg`: the Grasshopper mark (the insect alone, 24 px grid, `currentColor`), traced from a 900 px image with the legs a little thicker; the site draws it with `src/frontend/components/brand/GrasshopperIcon.tsx` |
| `fonts/` | Space Mono Bold and Regular (licence `OFL-SpaceMono.txt`); `Inter-Bold.ttf` (licence `OFL-Inter.txt`): Inter 4.000 (The Inter Project Authors, version string `4.000;git-a52131595`), the static instance of Inter Variable at wght 700, opsz 14, for the outlines of the name in the mail header and the link preview images (`src/frontend/scripts/build-logo-assets.mjs`); not used at runtime |
| `source/` | the generator scripts (node only, no packages) |

## The marks

- **Two-dice logo** = loader C at rest. The front die shows C, S, C on its three visible faces (S on top). The back
  die shows the 6 on top, with 5 and 2. The poses were traced from the reference drawing.
- **Simple logo** = loader A at rest. One cube in the isometric view: C left, S top, C right.
- Each die has one outline all around and lines on every inner edge. The faces are filled and lightly shaded. The
  letters and pips are cut out. Each logo has a soft ground shadow.
- Letters: Space Mono Bold outlines. No font is needed at runtime.

## Colours

| Role | Light | Dark |
| --- | --- | --- |
| Petrol (faces with C) | `#004E73` | `#2F8DB0` |
| Teal (faces with S or 6) | `#17A698` | `#5CD6C9` |
| Outline | `#03141B` | `#E6EDF3` |
| Shadow | `#000000` at 12--14 % | `#E6EDF3` at 12--14 % |
| Background | `#FFFFFF` | `#0D1117` |

Face shading: white over the faces that face the light, black over the others (`shade4` in `source/dice3d.mjs`).

### The DDU scheme

The site has two colour schemes. The table above is the scheme "CSC", the colours of the logo itself. The default
scheme of the site, "DDU", shows the same dice in pink in light and in blue in dark. Shapes, shading and motion do
not change. The fixed files of the site (tab icon, app icons, link preview, mail header) take the DDU dice.

| Role | Light | Dark |
| --- | --- | --- |
| Faces with C | `#B8195F` | `#4080FF` |
| Faces with S or 6 | `#EF509C` | `#002CFF` |
| Outline | `#03141B` | `#E6EDF3` |
| Shadow | `#000000` at 12--14 % | `#E6EDF3` at 12--14 % |

## The loaders

All three are kept. Pick the one that fits the occasion.

| Variant | Attribute | Motion |
| --- | --- | --- |
| A tumble | `variant="tumble"` (default) | quarter turns with small hops, 2.6 s loop, lands flat |
| B corner bounce | `variant="corner"` | face, corner, face, corner, face, then rest, 2.7 s loop |
| C two dice | `variant="pair"` | both dice drop in once (0.98 s), then hop and tumble every 1.7 s |

```html
<script src="csc-dice-loader.js"></script>
<csc-dice-loader variant="corner" style="--size:120px"></csc-dice-loader>
```

- SVG in a shadow root, redrawn each animation frame. It pauses when it is off screen (IntersectionObserver).
- `prefers-reduced-motion`: the rest pose with a slow opacity pulse.
- `role="status"` and `aria-label="Loading"` unless the page sets them.
- Attributes: `t="<ms>"` freezes it at that time (for screenshots); `paused` stops it.
- CSS variables: `--csc-petrol`, `--csc-teal`, `--csc-line`, `--csc-shadow`, `--size`.
- No eval and no inline script: load the file from the same origin or with the page's nonce. It writes inline
  styles (a `<style>` in the shadow root, `style` attributes on the SVG), so `style-src` needs `'unsafe-inline'`.
  The site's CSP (`src/frontend/lib/csp.ts`) already allows that. Define it on the client only (it uses
  `HTMLElement` and `customElements`).

## Regenerate

From `source/` (node 20 or later):

```
node glyphs.mjs    # Space Mono outlines -> glyphs-data.js
node logo6.mjs     # ../logo/svg/*.svg, ../logo/preview/logo-sheet.html, ../logo/affinity/aff6-script.js
node loader5.mjs   # ../loader/csc-dice-loader.js, index.html, filmstrip5.html
sh shot.sh ../logo/preview/logo-sheet.html ../logo/preview/logo-sheet.png 1300 760   # headless Edge screenshot
```

| Script | Role |
| --- | --- |
| `geom.mjs` | cubic Bezier paths, transforms |
| `ttf.mjs` | small TrueType reader (glyph outlines) |
| `dice3d.mjs` | rotations, die silhouette and edges, face shading, `fitR` (rotation from three traced edge vectors) |
| `cube5.mjs` | the shared cube renderer, the three motions, `restScene` for the logos |
| `loader5-component.js` | the custom element |
| `aff6-template.js` | Affinity script template; `logo6.mjs` fills in the data |
