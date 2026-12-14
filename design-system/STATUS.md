# Status --- logo and loaders (2026-12-14, after releases 0.6.4.9 and 0.6.4.10)

## Final (accepted by the maintainer)

- **Two-dice logo:** loader C at rest. Files: `logo/svg/csc6-dice-light.svg`, `logo/svg/csc6-dice-dark.svg`.
- **Simple (static) logo:** loader A at rest. Files: `logo/svg/csc6-cube-light.svg`, `logo/svg/csc6-cube-dark.svg`.
- **Loaders:** all three are kept: A tumble, B corner bounce, C two dice. One element, `loader/csc-dice-loader.js`.
- **Typeface:** Space Mono Bold for the letters on the dice. The name "Catalog of Second Chances" is set in Inter,
  the font of the site (maintainer, 2026-12-10, replacing the Space Mono wordmark). Titillium Web is no longer used.
- **Colours:** petrol `#004E73` and teal `#17A698` (dark theme `#2F8DB0` and `#5CD6C9`), outline `#03141B` / `#E6EDF3`.
- **Affinity:** the maintainer saved the iterations in `logo/` (`..._V1.af` to `..._V6.af`). V6 holds the final logos;
  `logo/affinity/aff6-script.js` rebuilds them.
- **Dropped:** the flat C S C square for small sizes. Small sizes use the simple logo.

## Checked

- The SVGs regenerated from `source/` are byte-identical to the accepted ones.
- The Affinity render of the script matches the SVGs: same geometry, colours, outline widths, shadows and the gap
  between the dice. In Affinity, each die's outline path clips its faces.
- Filmstrips of A, B and C, light and dark: `loader/preview/loader-filmstrip.png`.
- `design-system/` is committed (`b08bcdad`; the Inter font in the 0.6.4.8 release commits).

## On the site (release 0.6.4.8, 2026-12-10)

- **Done:** the site integration (release item f; brief `.dev/BRIEF_logo_0.6.4.8.md`, items 1 to 41). Sidebar (DDU
  logo above the two-dice logo, the name below; collapsed: the DDU logo above the simple logo), home (two-dice logo
  that drops in once, the name beside it in Inter, the animated home text), sign-in, footer (DDU logo), tab icon, app
  icons, link preview image, mail header (one PNG for light and one for dark). Loader A (tumble) on loading pages and
  panels and in the 3D viewer.
- **Derived files:** `src/frontend/scripts/build-logo-assets.mjs` writes every site file from this folder (see
  NOTES.md, "Derived files"). Rerun it after a change to `source/`.
- **Not used on the site yet:** loaders B (corner bounce) and C (two dice) apart from the home drop-in; an SVG lockup
  as one file (the site sets the name as real text).
- **Mail logo checked (2026-12-14):** a test mail from the admin page "Mail templates" shows the logo correctly in
  Apple Mail and Outlook.
- **Not tested:** the simple logo at 16 px in the browser tab beyond a look by eye; the dark mail logo in clients that
  darken mail without `prefers-color-scheme` (Gmail apps): test with the admin page "Mail templates", "Send me a test".
- **Repository hygiene:** Affinity lock files (`*.af~lock~`) are in `.gitignore`.

## The DDU scheme (release 0.6.4.9, 2026-12-14)

- **Accepted by the maintainer:** the site has two colour schemes, "DDU" (the default) and "CSC", chosen in Settings
  (decision 8.209). In the DDU scheme the dice are pink in light (faces with C `#B8195F`, faces with S or 6
  `#EF509C`) and blue in dark (C `#4080FF`, S or 6 `#002CFF`): each carries the real CI colour on one face. In the
  CSC scheme the dice keep petrol and teal; the CSC files are byte-identical to the accepted ones.
- **Files:** `logo/svg/csc6-{dice,cube}-ddu-{light,dark}.svg`; on the site `public/logo/csc-{dice,cube}-ddu-{light,dark}.svg`.
  The loader takes its colours from CSS variables (`--csc-petrol`, `--csc-teal`, `--csc-line`, `--csc-shadow`), so
  `loader/csc-dice-loader.js` is unchanged.
- **Fixed files** (tab icon, app icons, link preview, mail header) show the DDU dice, since they cannot follow the
  scheme of a device.
- **Not checked:** the new tab icon in a real browser tab, the pink and blue mail logo in mail clients, Firefox and
  Safari. The Affinity script `logo/affinity/aff6-script.js` holds only the CSC colours.
- **0.6.4.10 (2026-12-14):** the information pills of the CSC scheme are teal, as in DDU (no change to the logo).
