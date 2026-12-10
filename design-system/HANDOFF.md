# Handoff --- CSC logo and dice loaders

**2026-12-10:** the design is finished and accepted. Read `STATUS.md` (what is final, what is open), `README.md`
(files, colours, how to use and regenerate) and `NOTES.md` (how it is built).

## Where things are

- `design-system/`: the final files and the generator scripts. Use these.
- `.dev/logo/` (ignored by git): the full design history, rounds 1--6. It has older scripts (`round3.mjs`,
  `round4.mjs`, `loader4.mjs`, `affdata*.mjs`, ...), all renders in `out/`, and a log of the rounds in
  `.dev/logo/README.md`. It is not needed to continue.
- The preview page is published as a private artifact, "CSC dice loaders", with the same content as
  `loader/index.html`.

## Decisions, in short

1. Space Mono, petrol `#004E73` and teal.
2. Dice are filled with an outline all around: they read as objects, not as three surfaces.
3. One renderer for all loaders and logos. The logos are the loaders' rest poses: the two-dice logo is loader C at
   rest, the simple logo is loader A at rest.
4. In the two-dice mark, the C S C die is in front. The 6 is on the back die, on its top face.
5. The two-dice orientation follows the reference drawing (both dice seen from above, the front die leaning left).
6. All three loaders are kept (A tumble, B corner bounce, C two dice); pick by occasion.
7. The flat C S C square is dropped.

## Next

- Site integration (release item f of 0.6.4.8) by the implementation session: `.dev/BRIEF_logo_0.6.4.8.md`
  (filled in, points to `design-system/`).
- Derive the PNGs (favicons, app icons, mail header), the Open Graph image and an SVG lockup (see `NOTES.md`).
- `design-system/` is committed by the maintainer (2026-12-10); `*.af~lock~` is in `.gitignore`.

## Standing rules

The maintainer makes every commit, push and production step. ASCII only in code; no emoji. No names of people or
accounts in committed files. Fonts: Space Mono is OFL, and its licence file stays beside the font files.
