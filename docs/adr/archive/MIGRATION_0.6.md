# Migration from 0.5 to 0.6 --- archived

> **Archived 2026-12-15.** Sections 8, 9 and 10.5 of `DATA_MODEL_SPEC.md`, moved here unchanged. The migration ran at
> the cutover to 0.6.0.0 (2026-10-09). "Section N" means the section of the data model spec; the code is
> `src/backend/apps/catalog/migration06/`, the runner `scripts/db_maintenance/migrate_06.py`.

## 8. Migration from 0.5

### 8.0 Release path (decision 6.7)

| release | branch | contents |
|---|---|---|
| **0.5.1.0** | `v-0.5.1.0` | (a) backend logs `X-CSC-Client` (does not enforce); every GH UserObject sends `gh-userobjects/0.5.1.0`; shipped through `CSC_Update`. Purpose: at cutover, old clients are identifiable and stoppable. (b) **Runtime bump Python 3.9.18 --> 3.13** on Uberspace 7 (decision 6.12), isolated from any data-model change: new venv, `csc_env.yml`, README cron lines `python3.9` --> `python3.13`, `requirements.txt` + `constraints.txt` pinning the **glibc-2.17 ceiling** (`numpy<2.3`, `scipy<1.17`, `scikit-learn<1.8`, `robust-laplacian<1.1`; comment explains U7 = CentOS 7, newer wheels are manylinux_2_28). (c) photo-metadata strip at upload + cleanup of stored photos (7.13, step 14). (d) release + deploy pipeline: one version, tag-driven release, approval-gated deploy (8.5). **Released 2026-09-28.** |
| **0.6.0.0** | `v-0.6.0.0` | this spec in backend + web frontend; header **enforced** (section 7.4); **GH bridge**: the UserObjects adapted to the new model with minimal workflow change (`type` input --> `original_function`, extrusion input --> authored prism proxy, salvage inputs --> `origin`, no client-side consume after split, create-as-draft + submit, header `gh-userobjects/0.6.0.0`). **Builder components** (decision 7.6): `Actor`, `Origin`, `IdentityMetadata`, `SnapshotMetadata` each output a JSON fragment of the API payload; `CreateComponentIdentity` / `CreateComponentSnapshot` take ID, dataset, metadata objects, geometry (+ parents) --- ~8 inputs instead of 22 / 16 --- and no longer compute PCA or reduce meshes (6.14). `MarkerPoints` and `Reinforcements` inputs removed (7.7, 7.8); **one evidence path**: `ReinforcementLayout` builder + generic `AddEvidence` (7.8). |
| after 0.6 | --- | full GH interface rebuild (Python or C# `.gha`), designed separately. |
| after 0.6 | --- | **Uberspace 8** (Arch, systemd) once out of public beta: lifts the constraints pins; supervisord `.ini` --> systemd units. MongoDB is on Atlas, unaffected. Infrastructure item, not in this spec. |

**No field aliases** survive into 0.6 (`type`, `extrusions`, `validated`, `consumed_at`,
`salvage_*`, `condition`): each would be semantically wrong under the new model, not merely
old. **`pca_frame` is renamed `frame`** (decision 7.10): the algorithm is no longer PCA, so the
old name would be wrong; `bbx` keeps its name (extents along the frame); `bbx_origin` (= `frame.o`)
is dropped. GH `ApplyPCAFrame` becomes `ApplyFrame`.

**Cutover:** 0.5.1.0 runs in production while 0.6 is built against migrated copies of the dumps.
At cutover the scripts below run on the then-current production dump; their
abort-on-unclassifiable guards catch drift since 260916. Minimum client version is set to
`0.6.0.0` in the same deploy.

### 8.1 Scripts

Every step is a function in `apps/catalog/migration06/steps.py` (the pure mappings in
`mappings.py`, unit-tested), run through **one command**,
`scripts/db_maintenance/migrate_06.py --all | --steps 1,1b,... | --list [--dry-run]`; the
script names in the table are the steps' titles. Each step is idempotent (it selects only
documents still in the 0.5 shape), validates what it builds against the 0.6 models, and writes
nothing when a guard aborts. All run at cutover (section 8.0) on the then-current dump, **in the
order of this table** (`run`); `after` names the steps whose output a step reads. Step IDs are
stable names (the decision log cites them), not the order. Step 14 may also run on 0.5 once
its upload pipeline strips EXIF (done in 0.5.1.0); 11b runs after cutover. **Rehearsal:**
`invoke rehearse --dump 260916 [--assets <asset folder>]` --- throwaway `mongod`, all steps,
a second run that must change nothing, `check_invariants`, per-dataset report; the spec's
260916 numbers are asserted by `tests/api/test_migration06_dump.py` (`CSC_DUMP_DIR`).
**Rehearsed 2026-09-30 on 260916: 0 invariant errors** (7 warnings: no dataset has a moderator
until memberships are assigned), idempotent, 70 fixture files.

| run | step | script | after | what |
|---|---|---|---|---|
| 0 | 11a | (in `migrate_06.py`) | --- | rename 0.5 dataset slugs before anything reads them (decision 8.24): `sas_cita_scans` --> `beyond_debris` ("Beyond Debris"). A `datasets` document made under the old slug moves to the new one. 260916: 71 identities. Steps 9b, 10 and 11 read the new slugs. |
| 1 | 1 | `migrate_add_snapshot_effective_from.py` | --- | `effective_from` by the 8.10 default --- v0: `origin.at` + precision when known (Corian 2022-10-26 day, ZirKuS 2024-07-24 day for all 16, `schoenes_neues_feld` 2026-05-19 day; children: their `created`), else the robot scan's time (`attributes.3d_scan_metadata.created_utc`, the 70 `ddu_build_with_debris` stones), else `created` (`exact`); v1+: `created` (`exact`). Computes `origin.at` with step 10's mapping function (step 10 writes and drops the 0.5 fields later), so the run order is unchanged. 260916: 4 identities have a v1; `created` is monotonic in `version` for all of them --- the script asserts that and aborts otherwise. |
| 2 | 1b | `migrate_snapshot_validated_to_status.py` | 1 | `validated: true --> status: published`; `false --> pending`; drop `validated`. Rejected 0.5 snapshots were deleted, so none map to `rejected`. |
| 3 | 1c | `migrate_init_06_fields.py` | 1b | initialise every new field to its empty value so no reader meets a missing key: snapshots `supersedes` / `superseded_by` / `status_changed_*` = null, `capture` = null, `effective_from_precision` from step 1; identities `withdrawn` = null, `past_cycles` = [], `properties` = {}; later steps overwrite where they have data. Identities: `created_by_user_id` = their v0 `added_by_user_id` (8.9) Nulls in list / dict fields become empty, as the 0.6 models expect (found by `check_invariants.py` on 260916): `geometry.meshes` null on 531 snapshots and `geometry.point_clouds` on 700 --> `[]`, `mesh_ply_resolutions` null on 532 --> `{}`, `manufactured_precision` null on 6 identities --> `unknown`. |
| 4 | 9 | `migrate_drop_snapshot_fields.py` | --- | `$unset` `processes` (empty in all 701) and `assembly` (false in all 701) --- 6.13; `virtual` (false in all 701) --- 7.12; `iframe` (always identity) --- 7.11. Aborts if any snapshot has `virtual: true`. |
| 5 | 2 | `migrate_rename_measurements_collection.py` | --- | drop the empty `component_measurements`; bind `component_evidence`. |
| 6 | 11 | `migrate_datasets_collection.py` | --- | create the 7 `datasets` docs from distinct `identity.dataset` values, `members: []`; `beyond_debris` gets its description (8.25). Visibility: `catalog` for `mineral_composite_panels`, `beyond_debris`, `ddu_build_with_debris`, `ddu_aggregations`; `members` for `dbu_zirkus`, `schoenes_neues_feld`, `spa_example_data`. `admin` stays global admin. Memberships are **not** migrated --- step 11b adds owners, the two moderators and per-dataset members (8.25, 8.26); everything else is assigned by admin through the extended user-administration frontend (deliverable: dataset CRUD + per-dataset member/role editor under `/admin`). |
| 7 | 12 | `migrate_material_vocab.py` | --- | seed `materials` (section 2.10); map `corian --> mineral_composite` + `trade_name: "Corian"`, `concrete --> concrete`, `brick --> fired_clay`, `aerated-concrete --> autoclaved_aerated_concrete`, `asphalt --> asphalt`, `steel --> steel`, `wood --> timber`; derive `material_class` (`derived`). Aborts on any unmapped value. Runs before 10b (inheritance compares `material`/`trade_name`). |
| 8 | 3 | `migrate_type_to_original_function.py` | --- | `panel-->IfcPlate`, `beam-->IfcBeam`, `column-->IfcColumn`, `slab-->IfcSlab`, `brick-->IfcBuildingElementPart` (6.13; no 0.5 identity uses it), `pipe-->IfcPipeSegment`, `profile-->IfcMember`, `connector-->IfcDiscreteAccessory`, `rubble-->CscDebris`, `other-->IfcBuildingElementProxy`. Drops `type` (no alias, section 8.0). |
| 9 | 10 | `migrate_salvage_to_origin.py` | --- | Hand-mapped, not string-copied --- the 0.5 data holds only 4 distinct `salvage_source` values (table below). `salvaged_at` --> `origin.at`, precision `day` (all stored values are midnight). Identities with no salvage data get `origin.kind` from their dataset (table below). Drops `salvage_source`, `salvaged_at`. |
| 10 | 10c | `migrate_consumed_to_exit.py` | --- | 42 consumed identities (260916): by rule: consumed with catalogued children --> `{kind: split, at: <earliest child's first effective_from> (I18), precision exact, recorded_by_user_id: null}` (in 260916 that equals `consumed_at` to the microsecond for all 37; a difference is reported); consumed without children in `ddu_build_with_debris` --> `{kind: installed, notes: "modified by students during the workshop; resulting pieces not catalogued"}`, in `ddu_aggregations` --> `{kind: lost, notes: same}`, `at` = `consumed_at`; anything else aborts. **260916: 37 split (36 panels + 1 aggregations component that was cut again), 5 installed, 0 lost** --- the draft's "1 lost" was that aggregations component before its own cut was catalogued. All others `exit: null`, `past_cycles: []`. Drops `consumed_at`. |
| 11 | 10b | `migrate_lineage_inheritance.py` | 3, 10, 12 | after 3 and 10. For every identity with `parent_identities`: set `inherited_from`; for each inheritable field equal to the parent's value --> list it in `inherited_fields`. **`manufactured_at` on the 45 children holds their creation timestamp (GH wrote it)** --> overwrite with the parent's (all `unknown`) and list it as inherited; the cut moment survives as the child's first-snapshot `effective_from` (step 1). Roots get `inherited_fields: []`, `inherited_from: null`. |
| 12 | 6 | `migrate_attributes_cleanup.py` | 1c | `attributes.primitive` --> dropped (now derivable); `attributes.scan` --> `capture.notes`; `attributes.3d_scan_metadata` --> `capture{method: photogrammetry, captured_at: created_utc}` **on the identity's v0 snapshot** (7.7; device and software are not in the metadata); `attributes.scan` --> `capture.notes: "scan <n>"`; local paths dropped. 260916: 141 captures (70 robot scans, 71 `beyond_debris`). |
| 13 | 6c | `migrate_capture_context.py` | 6 | the 70 `ddu_build_with_debris` snapshots (7.7): `geometry.marker_points` --> `capture.markers` by **order**: the import wrote the four blue rig markers first (`blue_1..4`, `role: rig`; asserted within 50 mm of the marker plane), then the green ones on the stone (`green_1..`, `role: component`; asserted z > 100 mm) --- in 260916 all 70 scans follow it, while the "+/-120 mm cross" of the draft fails on 7 (rotated or shifted planes); the source OBJs are not available. `meshes[1]` (`end_effector`) --> `capture.fixtures[0]`, its `detailed.ply` (else `reduced.ply`; one scan has neither --- its inline mesh is exported) moved to `capture/<sid>/fixtures/0.ply`, inline copy and `reduced.ply` dropped, `mesh_ply_resolutions["1"]` removed; `capture.coordinate_system = {name: "DDU robot gripper marker plane"}`. Drops `geometry.marker_points`. Asserts every moved mesh is the effector: every vertex within r 170 mm of the gripper axis, z -260 ... 310 mm (the robot pipeline cut it out with a cylinder r 160, h 300 --- `3d_scan_metadata.step4.cylinder_split`). 260916: 70 snapshots, 337 markers, 70 fixture files. |
| 14 | 6d | `migrate_reinforcements_to_evidence.py` | 2 | the 1 snapshot with `geometry.reinforcements` (dbu_zirkus, 35 bars): one `reinforcement_layout` record (7.8) --- `basis: drawing` (user: the bars were modelled after the original drawing), bars copied, `position = {kind: none, snapshot_id: that snapshot, description}`, `status: published`, `verification: unverified`, `observed_at` = snapshot `created` (day), `recorded_by` = snapshot author. Drops `geometry.reinforcements`. |
| 15 | 6b | `migrate_condition_to_evidence.py` | 2 | **only grades from datasets where they vary** (decision 7.9; 260916: `schoenes_neues_feld`, 5 snapshots) --- a value uniform across a dataset is a batch default and is dropped (698 x `2`); the script prints the per-dataset table and takes an override list. Each migrated snapshot --> one `component_evidence` record: `method: visual_inspection`, `summary: {condition_grade, value, ordinal, claimed}`, `source_tier: visual`, `status: published`, `verification: unverified`, `performed_by: [{kind: user, user_id: added_by_user_id}]`, `observed_at: snapshot.created` (precision `day`), `position: {kind: none, snapshot_id}`. Then drop `condition`. |
| 16 | 4 | `migrate_extrusions_to_proxies.py` | --- | each `geometry.extrusions[i]` --> `proxies[i] = {primitive: prism, role: primary if i==0, params: {profile, height}, placement: the extrusion's own placement, fit: {method: authored}}`. Remove `extrusions`. |
| 17 | 9b | `migrate_complexity_source.py` | 11a | `beyond_debris` (71): keep value, `complexity_source: assigned`. All others (630, batch defaults): `complexity_source: derived`, value recomputed by stage 5 of `main_geometry.py`. |
| 18 | 5 | `main_geometry.py --stages frame,shape_class --recompute` | 3, 4, 6c | every snapshot gets `frame` + `bbx` by the 7.10 rule (min-volume box, axis convention); `pca_frame` and `bbx_origin` `$unset`. Replaces the planned `migrate_obb_to_box_proxy.py` --- the frame is no longer a proxy. Prints, per dataset, how many frames changed axis order vs. 0.5 (expected: diagonal cases, columns). **Must run after 4 (authored prisms), 6c (gripper leaves `geometry`) and 3 (column rule reads `original_function`).** |
| 19 | 7 | `main_geometry.py --stages proxies,descriptors,complexity,previews --recompute` | 5, 9b | fits, residuals, deviation maps, descriptors (frame-aligned, version bump), complexity, previews (6.14). |
| 20 | 8 | `main_geometry.py --stages shape_class,frame --recompute` | 7 + threshold tuning | after threshold tuning: recompute `shape_class`; where it changed, stages 3--5 rerun by fingerprint (8.7); the frame does not depend on the class (8.52). An ordinary recompute, no special pass. |
| 21 | 13 | `migrate_archive_designs.py` | --- | decision 7.11: export the whole `designs` collection to `designs_archive_<yymmdd>.json` next to the cutover dump, verify the document count, then drop the collection. |
| 21b | 15 | (in `migrate_06.py`) | --- | decision 8.28: lowercase every `users.username` and the copies `added_by_username` (snapshots) and `recorded_by_username` (evidence); aborts, naming them, if two accounts would share a name. 261001: 10 of 31 accounts, no clash. |
| 22 | 14 | `migrate_strip_photo_gps.py` | --- | decision 7.13: re-save every stored snapshot photo without GPS / owner / serial (orientation, capture time, make / model kept); prints how many files carried GPS (260916 assets: 3 of 8). Independent of 0.6 --- can run as soon as the upload pipeline strips too. |
| post | 11b | `migrate_reattribute_shared_account.py` | cutover done, personal accounts exist | **after personal accounts exist; may run again for later mappings.** Input: a mapping file (untracked; template `scripts/db_maintenance/reattribute_06.example.json`): `from` = the source accounts (default `ddu`), then `datasets` / `identities` / `snapshots` --> personal user id or username; an explicit snapshot wins over its identity, the identity over its dataset; an unknown user aborts. Rewrites `added_by_user_id`/`added_by_username` on snapshots, `created_by_user_id` on identities (and `recorded_by_*` on migrated evidence, `performed_by` user actors), keeping `attribution_corrected: {from_user_id, at, by_user_id}` on each touched document so the correction is auditable. Adds the mapped users as `contributor` of the datasets they authored. Records the mapping does not cover stay with their source account and are counted (`left unmapped`). **`ddu` is not disabled** (decision 8.22): it stays as the internal user-role test account and, after the 8.24 mapping, owns no records. The 8.24 mapping, from `ddu` and `admin`, gives every record a personal owner (who is who: decisions 8.24--8.26 by role). The mapping's `moderators` become `moderator` of every dataset the migration created in step 11 (8.25; never of a dataset created later, 8.125 c); its `members` add roles per dataset (8.26; unknown roles abort); its `descriptions` set dataset descriptions (8.25). Roles are only ever added, so a rerun changes nothing. The filled-in mapping names people and stays untracked (`.dev/reattribute_06.json`; template `scripts/db_maintenance/reattribute_06.example.json`; decision 8.27). |

Step 10 mapping (dump 260916):

| 0.5 `salvage_source` | n | --> `origin` |
|---|---|---|
| `Rosskopf + Partner AG, Bahnhofstrasse 16, 09573 Augustusburg` | 521 (477 `mineral_composite_panels` + 44 split children in `ddu_aggregations`) | `kind: offcut`, `at: 2022-10-26` (day), `place: {name: "Rosskopf + Partner AG", address: "Bahnhofstrasse 16, 09573 Augustusburg"}`, `performed_by: [{kind: organization, name: "Rosskopf + Partner AG", role: ...}]` |
| `ExFeld Architektur, TU Darmstadt` | 4 (`schoenes_neues_feld`) | `kind: unknown`, `at: 2026-05-19` (day), `place: {name: "ExFeld", address: "TU Darmstadt"}` --- ExFeld is the location, not an institution; `performed_by: []` |
| `Guenther Behnisch Strasse, TU Darmstadt Lichtwiese Campus, 64287 Darmstadt, Germany` | 1 (`dbu_zirkus` beam) | same as the `dbu_zirkus` row below |
| `Measured by Hand, Parent not found (ID:69da...)` | 1 | `kind: unknown`, string --> `origin.notes` |
| *(none)* `beyond_debris` (0.5 `sas_cita_scans`) | 71 | `kind: demolition`, rest null |
| *(none)* `ddu_build_with_debris` | 70 | `kind: demolition`, rest null |
| *(none)* `spa_example_data` | 9 | `kind: unknown` |
| *(none)* `ddu_aggregations` without parent | 4 | as the Rosskopf row (`offcut`) |
| *(none)* child without salvage data | 1 | its parents' origin when they agree (the one component cut from an aggregations child); step 10b lists it as inherited |
| all 16 `dbu_zirkus` | 16 | `kind: deinstallation`, `place: {name: "TU Darmstadt Lichtwiese Campus", address: "Guenther-Behnisch-Strasse, 64287 Darmstadt, Germany"}`, `construction_work: {name: "Lichtwiese Campus Infrastructure --- pedestrian bridge", use: "pedestrian bridge"}`, `at: 2024-07-24` (day) --- one deinstallation for all 16 (user, 2026-09-28) |

Frontend: regenerate models; replace every `type` and `extrusions` consumer. Grasshopper: bump
all UserObjects (breaking).

---

## 9. Decided questions (carried through grilling)

Every question raised during grilling, with the decision that closed it. (Number 3 was never
assigned in the first draft; the numbering is kept so older references stay valid.)

1. *(decided 6.5: `reviewer` is a per-dataset membership role, orthogonal to `moderator`)*
2. *(decided 6.11: no new dependency; in-house RANSAC on numpy)*
4. *(decided 6.13: `IfcBuildingElementPart`)*
5. *(decided 6.13: `processes` and `assembly` removed)*
6. *(decided 6.13: merges --> union of ranges, weakest confidence x k)*
7. *(decided 6.10: controlled `materials` collection + LoW ch. 17 class + `trade_name`)*
8. *(decided 6.13: `email` only admin + moderator(D))*
9. *(decided 7.1: one web form from the component page --- fan-out, repeat-from-last, multi-component; no sheet, no CSV import, no GH evidence component in 0.6. Decided 7.2: no campaign concept, `campaign_id` dropped)*
10. *(decided 6.7: 0.6.0.0 on `v-0.6.0.0`; no aliases; client header; GH bridge in 0.6)*
11. *(decided 6.14: one runner, ordered stages, cheap stages synchronous)*
12. *(decided: `condition` dropped; see section 2.6 `condition_grade`, section 8 6b)*
13. *(decided 6.1, 6.4, 6.8, 6.9: CPR proposals triaged --- see section 10.5)*
14. *(decided 6.15: `complexity` derived + overridable; beyond_debris ratings = tuning labels)*
15. *(decided 7.13: strip GPS / owner / serial at upload, keep orientation, capture time, make /
    model; one-off cleanup of stored photos --- 3 of 8 in the 260916 assets carried GPS)*

---

### 10.5 What this changed in the spec (triaged, decision 6.8)

1. ~~`identity.salvage_source` + `salvaged_at` --> `identity.deinstallation {...}`~~ **Decided
   (6.1), modified:** --> `identity.origin {kind, ...}` (section 3.1.1, section 2.8); maps to the CPR deinstallation
   fields only when `kind == deinstallation`.
**Triage rule (6.8):** breaking-or-rework-to-add-later --> 0.6; purely additive --> deferred.

2. `identity.identifiers[]` slot (section 10.2) --- **deferred** (additive). Tags keep the raw UUID;
   resolver `/id/{uuid}` **in 0.6** (6.9, section 7.5).
3. `identity.cpr_product_family` (derived, overridable) and `identity.processing_level` (assigned)
   --- **deferred** (additive; `origin.kind` + snapshot chain carry most of it meanwhile).
4. ~~`actor.notified_body_id`~~ --> `actor.accreditation {scheme: iso_17025 | notified_body, ...}`;
   `accredited` requires it (I22) --- **in 0.6** (adding the rule later would invalidate records).
5. Quantity vocabulary: `cpr_essential_characteristic` mapping column; `service_life`; `env_*`
   family with new source tier `calculated` --- **deferred** (additive: one evidence method +
   vocabulary rows).
6. Retention: tombstones --- **in 0.6** (decided 6.4).
7. A `GET /identities/{id}/export?format=cpr-dpp` projection (JSON, Annex V structure) ---
   **deferred** until the delegated act fixes the data dictionary (Recital 92).
