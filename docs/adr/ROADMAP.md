# Roadmap

Open work only, as of 2026-12-16 (production runs 0.6.4.12). What shipped is in `CHANGELOG.md`, why in
`DESIGN_DECISIONS.md`. Loose ideas without a decision are in `FUTURE.md`. The phased plan of 0.6.0.0 to 0.6.4.11 is
kept in `archive/IMPLEMENTATION_PLAN_0.6.md`; a decision that names "the plan" means that file.

Each release is grilled before it is built. An item leaves this file when it ships or is dropped.

## Next releases

**0.6.4.13 --- leftovers of 0.6.4.11 and Rhino 9 (8.211 to 8.214):** not grilled yet. With (e) it is a `--gh` release.
- (a) Dependabot #64, `actions/setup-node` 7.2.0 (from 2026-12-16).
- (b) `shadcn` 4.24.1 (from 2026-12-18, `npm install --before`), which pulls `ts-morph` 28 and `@ts-morph/common`
  0.29.1.
- (c) The analytics and map palettes in the colour roles of both schemes (8.208, 8.209), checked for colour
  blindness: `app/analytics/page.tsx` and `lib/mapColors.ts`, with the magenta `#d6146f` away from the primary pink.
  Needs grilling and frames.
- (d) Remove `src/frontend/tailwind.config.ts`, which Tailwind 4 does not read.
- (e) The Grasshopper user objects in Rhino 9 (Python 3.13) beside Rhino 8 (Python 3.9), decided in 8.213: one set of
  user objects, one header with `numpy<2.3` and `scipy<1.17`, one `csc_gh` per Rhino version. To build: the limits in
  `envs.json` and `headers.py`, `scripts_folder()` in `CSC_Update`, `Marshal.SizeOf` in `csc_gh/rhino.py`, the texts
  that say "Rhino 8", and the export of 31 user objects by hand. About one day of work and one day of tests in both
  Rhinos. To grill: the packages without a pin, the wording in user texts, the tests in Rhino 9. To check first: the
  update of an existing Rhino 8 environment, a full `CSC_Update` in Rhino 9, and a saved definition with the old header.
- (f) A correction in the History card shows its own version number and comes after the snapshot it corrects, in the
  graph, the list and the exports (8.214): `lanes.py` and `timeline.py` with tests, and the spec sections 3.2.2 and 7.1.

**0.6.5 --- reinforcement from Grasshopper (about 6--8 days):** a `--gh` release.
- (a) Units: every Grasshopper component scales by the document unit, all of them together (today stored millimetres
  are used 1:1, with a warning in other units). A prerequisite for placing scans.
- (b) RL8: a builder for the `rebar_spec` claim and its display, grilled together with (c). The steel grade of a layout
  stays inside the bars and does not enter the fold; the claim is the answer of 7.8.
- (c) Ferroscan to reinforcement layout: the report reader, bar detection, placement on the component and a draft
  through `AddEvidence`; the report image and PDF as attachments. The brief of 2026-10-10 is in the archived plan.
- (d) Several scans of one face: one layout or separate records.
- (e) Two leftovers of 0.6.4.4 (8.189): `Actor` can still shift slots when a needed input depends on another item's
  value; the unreachable return of `ApplyFrame`.
- (f) The Grasshopper descriptions follow the terms of 8.183 and 8.196 ("component", "snapshot", "My Work").

**0.6.6 --- interoperability (about 5--7 days):** the IFC export (`compose?format=ifc`): first the `ifcopenshell` wheel
check for the server, then IFC4 or IFC4x3, and single component or selection. The timeline as PROV-O, JSON-LD and
GraphML (8.140 h). Optionally a page the JSON-LD `@vocab` resolves to.

**0.6.7 --- shape descriptors (research, about 3--7 days):** HKS v2 behind a retrieval check: nothing ships when the
neighbours do not look right. If it holds: HKS on the Similarity Map and the HKS curve come back (hidden since
0.6.1.0), and a per-point heat map in the viewer. The SH descriptor (8.126, O19--O25 in `DESIGN_DECISIONS.md`) only
once its licence has arrived.

## Later, not scheduled

- **Modular Grasshopper components:** small components in place of the large ones, `FetchFilteredComponents` first (about
  twenty inputs): one per filter group, each with a filter object as output, and one fetch component that takes any
  number of them. To grill: the split, how filters combine, how existing definitions keep working. With it a check
  that a component on a canvas has the inputs its source declares, since `CSC_Update` leaves existing inputs alone.
- **Robot rubble scan pipeline:** `src/py_modules/csc_robot_rubble_scan_processing` still builds the 0.5 shape (`type`,
  `assembly`, `iframe`, `geometry.marker_points`), which the write model refuses. Before it runs again: the 0.6 create
  request, the markers as `capture.markers` with role `rig` (7.7), a trial upload against the local stack.
- **German as a second language of the web app:** about 6--10 days for the whole interface, 3--4 with the public pages
  first. To grill: the German terms in `CONTEXT.md`, backend errors as codes, a language per user for mails, the
  privacy page (the maintainer's own text). Grasshopper and MCP texts stay English.
- **Web controls for existing API routes:** GitHub issues #54 to #58.
- Gaps between the spec and the code, found in the check of 2026-12-15, each to be built or dropped from the
  decision: `?as_of=` on a single snapshot (8.36); a reason and a tombstone when a photo of a published snapshot is
  deleted (7.3 names the same rule as for attachments); a run that recomputes all `properties` after a change of
  the fold rule.
- "Show in viewer" for other positioned records (8.178, 8.194).
- An actor role for "retrieved the source" or "modeller" (a data-model grill, 8.194).
- Grasshopper sign-in without a password on macOS (Keychain); today it is Windows only.
- Ferroscan "the image in 3D": the report image placed on the scanned face in the viewer.
- MCP and access tokens for members, not only admins (`CSC_PAT_ROLES`).
- The partners on the credits page, once they agree.
- The "Install and update" row of the Grasshopper page is squeezed at phone width (audit F20).

## Outside a release (the maintainer)

- The corrections of eight scans of `ddu_build_with_debris` (8.212 d); in progress since 2026-12-16.
- The Atlas traffic measurement after 0.6.1.0: if it stays near the limits of the free tier, decide between a paid tier
  and a MongoDB on the server.
- The backend CI job back to `ubuntu-latest` once MongoDB 8.0 starts on the runner's kernel (SERVER-121912).
