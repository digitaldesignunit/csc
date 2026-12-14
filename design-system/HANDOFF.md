# Handoff --- CSC logo and dice loaders

**2026-12-14:** the design is finished and accepted, and it is on the site since release 0.6.4.8. Release 0.6.4.9 added
the DDU colours of the dice (pink in light, blue in dark) for the site's default colour scheme. Read `STATUS.md` (what is final, what is open), `README.md`
(files, colours, how to use and regenerate) and `NOTES.md` (how it is built).

## Where things are

- `design-system/`: the final files and the generator scripts. Use these.
- `.dev/logo/` (ignored by git): the full design history, rounds 1--6. It has older scripts (`round3.mjs`,
  `round4.mjs`, `loader4.mjs`, `affdata*.mjs`, ...), all renders in `out/`, and a log of the rounds in
  `.dev/logo/README.md`. It is not needed to continue.
- The preview page is published as a private artifact, "CSC dice loaders", with the same content as
  `loader/index.html`.

## Decisions, in short

1. Space Mono for the letters on the dice, petrol `#004E73` and teal. The name is set in Inter, the font of the site
   (maintainer, 2026-12-10).
2. Dice are filled with an outline all around: they read as objects, not as three surfaces.
3. One renderer for all loaders and logos. The logos are the loaders' rest poses: the two-dice logo is loader C at
   rest, the simple logo is loader A at rest.
4. In the two-dice mark, the C S C die is in front. The 6 is on the back die, on its top face.
5. The two-dice orientation follows the reference drawing (both dice seen from above, the front die leaning left).
6. All three loaders are kept (A tumble, B corner bounce, C two dice); pick by occasion.
7. The flat C S C square is dropped.
8. The site's DDU scheme shows the dice in pink (light) and blue (dark), each with the real CI colour on one face;
   the CSC scheme keeps petrol and teal (decision 8.209).

## Next

- Nothing is due. The site integration is released (0.6.4.8); `STATUS.md` lists what is not used or not tested.
- A change to the mark or the motion: edit `source/`, regenerate (README.md), then run
  `node scripts/build-logo-assets.mjs` in `src/frontend` so the site files follow.

## Standing rules

The maintainer makes every commit, push and production step. ASCII only in code; no emoji. No names of people or
accounts in committed files. Fonts: Space Mono and Inter are OFL, and their licence files stay beside the font files.
