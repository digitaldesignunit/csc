# Status --- logo and loaders (2026-12-10)

## Final (accepted by the maintainer)

- **Two-dice logo:** loader C at rest. Files: `logo/svg/csc6-dice-light.svg`, `logo/svg/csc6-dice-dark.svg`.
- **Simple (static) logo:** loader A at rest. Files: `logo/svg/csc6-cube-light.svg`, `logo/svg/csc6-cube-dark.svg`.
- **Loaders:** all three are kept: A tumble, B corner bounce, C two dice. One element, `loader/csc-dice-loader.js`.
- **Typeface:** Space Mono (Bold for the marks and the wordmark). Titillium Web is no longer used.
- **Colours:** petrol `#004E73` and teal `#17A698` (dark theme `#2F8DB0` and `#5CD6C9`), outline `#03141B` / `#E6EDF3`.
- **Affinity:** the maintainer saved the iterations in `logo/` (`..._V1.af` to `..._V6.af`). V6 holds the final logos;
  `logo/affinity/aff6-script.js` rebuilds them.
- **Dropped:** the flat C S C square for small sizes. Small sizes use the simple logo.

## Checked

- The SVGs regenerated from `source/` are byte-identical to the accepted ones.
- The Affinity render of the script matches the SVGs: same geometry, colours, outline widths, shadows and the gap
  between the dice. In Affinity, each die's outline path clips its faces.
- Filmstrips of A, B and C, light and dark: `loader/preview/loader-filmstrip.png`.
- `design-system/` is new and untracked. Nothing is staged or committed.

## Open

- **Site integration** (release item f, 0.6.4.8): the brief is `.dev/BRIEF_logo_0.6.4.8.md` (filled in by the
  coordinator on 2026-12-10; it points to this folder and uses the simple logo at small sizes).
- **Not yet made:** favicon and app icon PNGs, the mail header PNG, the Open Graph image (1200 x 630), and the
  lockup as one SVG file. Derive them from `logo/svg/` (see NOTES.md).
- **Not yet tested:** the simple logo at 16 px (favicon). The sheet goes down to 24 px.
- **Repository hygiene:** the maintainer commits `design-system/` (2026-12-10); Affinity lock files (`*.af~lock~`)
  are in `.gitignore`.
