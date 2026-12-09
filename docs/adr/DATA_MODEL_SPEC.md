# CSC Data Model Specification --- v0.6 (draft 5)

**Status:** draft 5, 2026-09-30 --- review gaps closed (decisions 1.1--8.22,
`docs/adr/DESIGN_DECISIONS.md`). Draft 4 2026-09-28 (consistency pass, 8.1--8.6), draft 3
2026-09-24 (7.x), draft 2 2026-09-23 (6.x), first draft
2026-09-12. Glossary: `CONTEXT.md` (repo root) --- field names follow its terms. Supersedes
the 0.5 measurements draft (2026-09-09, retired 2026-10-02): its domain research is Appendix A.0,
its standards in section 2.5 and the Sources list. Loose ideas beyond 0.6: `docs/adr/FUTURE.md`.
Nothing here is open; items marked **deferred** are out of 0.6 by the triage rule (6.8).
**Precedent:** the hybrid-representation ideas here --- proxies that keep their deviation from
the scan, `{range, confidence, source}` property descriptors, resolution following design
relevance --- follow M. Bernhard, *HYBREP: A Hybrid Representation Framework for Computational
Design with Reclaimed Building Elements* (DBT, ETH Zuerich; `reference/pdf/Bernhard_HYBREP.pdf`).
CSC does not adopt the name; it adopts the ideas and cites the paper.
**Regulatory reference:** Regulation (EU) 2024/3110 (recast CPR). Every field it touches carries a
`CPR:` note pointing at the article/annex; the full analysis is section 10, the wider EU passport
landscape section 10.6.
**Target:** 0.6.0.0 on branch `v-0.6.0.0` (decision 6.7); release path section 8.0.
**Calibration:** research prototype. Correctness and best practice over migration cost.

---

## 0. Reading guide

| Section | Contains |
|---|---|
| 1 | Conceptual model --- the entities and the four rules that bind them |
| 2 | Vocabularies --- every controlled list, with authority and extension policy |
| 3 | Documents --- field-by-field for each collection (identities, snapshots, evidence, datasets, users, materials, change log), plus on-disk companions |
| 4 | Derivations --- the pure functions that compute derived fields |
| 5 | Invariants --- what the backend must reject |
| 6 | Type x representation matrix |
| 7 | API surface |
| 8 | Migration from 0.5 |
| 9 | Decided questions (index into the decision log) |
| 10 | CPR 2024/3110 & DPP alignment |
| A | Evidence payloads: domain notes, rebound hammer, core compression, non-instrumental kinds, reinforcement layout |
| B | Proxy primitive definitions: params, faces, UV |

---

## 1. Conceptual model

```
Dataset ----------------------------- "which project" --- membership, roles, visibility (section 3.6)
  |
  +-1:N-> ComponentIdentity ----------- "which physical component"
            |  original_function (IFC name), material (+ class, trade name)
            |  origin / exit / past_cycles         how it entered and left circulation (section 3.1.1, section 3.1.3)
            |  parent_identities[] + inherited_fields   split / merge lineage (section 3.1.2)
            |  properties {...}                      DERIVED: identity-scoped quantities (section 4.4)
            |  withdrawn                           record-level tombstone (section 3.1.4)
            |
            +-1:N-> ComponentSnapshot ----- "what state, what shape, from when"
            |         status, supersedes           moderation lifecycle; corrections (section 3.2.2)
            |         effective_from               valid-time start of this state (section 4.1)
            |         geometry                     meshes[] / point_clouds[] / proxies[] --- the component only
            |           proxies[].deviation_maps   per-face images (files)
            |         capture                      how the geometry was recorded: coordinates, markers, fixtures (section 3.2.3)
            |         frame + bbx                  DERIVED standard orientation and size (section 4.3 stage 1)
            |         shape_class, complexity      DERIVED, overridable (section 4.2, section 4.2b)
            |         descriptors, properties {...}  DERIVED (runner stage 4; as-of fold section 4.4)
            |
            +-1:N-> Evidence -------------- "what was observed or claimed, by whom, when"
                      method (discriminator)       rebound_hammer | core_compression | ... | reinforcement_layout
                      observed_at / sampled_at     two valid times (section 3.3)
                      position                     optional, in ONE snapshot's coordinates
                      summary (+ derived[])        normalised results --- the fold input
                      payload, attachments[]       method-specific, typed; files
                      status + verification        moderation vs. epistemic (section 3.3.3)

Materials (section 2.10) and users (section 3.7) are reference collections. No Design entity --- designs left
CSC (decision 7.11); the reuse function lives in design tools.
```

Four rules:

1. **Identity is the anchor.** Evidence and properties attach to the identity. Geometry attaches
   to snapshots. Nothing attaches to "the component" in the abstract.
2. **Derived fields are never authored.** `properties`, `frame` / `bbx`, `shape_class`,
   `complexity`, `material_class`, fitted `proxies[]`, `descriptors`, inherited fields, snapshot
   context --- all computed by a named pure function (or server-side propagation) from stored
   inputs. Overrides, where allowed, are recorded as overrides (`*_source: assigned`,
   `inherited_fields` minus the field).
3. **Raw and derived stay distinct.** A rebound median is measured; a strength inferred from it is
   derived and names its model. A property's `source` tier says which kind of evidence produced it.
4. **Time is bitemporal-lite.** `created`/`lastmodified` are transaction time (when the row
   changed). `effective_from`, `observed_at`, `sampled_at` are valid time (when reality changed).
   Never conflate them.

---

## 2. Vocabularies

Extension policy for every vocabulary: values live in code (`apps/catalog/vocab.py`, replacing
`catalog_meta_vocab.py` for these lists), each with a display label. A vocabulary change is a code
change with a migration if it renames. **Two exceptions live in collections** because they grow
with the projects, not with the code: `datasets` (section 3.6) and `materials` (section 2.10, seeded from
code, admin-extensible). The 0.5 `merge_additional_with_catalog` pattern (DB distinct values union
code list) is **removed**.

### 2.1 `original_function` (identity)

IFC element-class **names only**. No IFC structure is imported.

| value | label | notes |
|---|---|---|
| `IfcBeam` | Beam | |
| `IfcColumn` | Column | |
| `IfcSlab` | Slab | horizontal planar, structural |
| `IfcPlate` | Plate / Panel | non-structural planar; the 527 corian panels |
| `IfcWall` | Wall | |
| `IfcMember` | Member | linear, function not beam/column (bracing, purlin) |
| `IfcPipeSegment` | Pipe | |
| `IfcFooting` | Footing | |
| `IfcDiscreteAccessory` | Accessory / Connector | |
| `IfcBuildingElementPart` | Element part (masonry unit, ...) | IFC 4.3.2: component used to compose a building element. A whole reclaimed brick/block (decision 6.13); brick *rubble* stays `CscDebris` |
| `IfcWindow` | Window | decision 8.107 |
| `IfcDoor` | Door / gate | decision 8.107 |
| `IfcStair` | Stair | decision 8.107; an assembly, `composite` |
| `IfcRailing` | Railing / balustrade | decision 8.107 |
| `IfcDuctSegment` | Duct | decision 8.107 |
| `IfcBuildingElementProxy` | Unknown | function not known |
| `CscDebris` | Debris | CSC extension: no prior function as a discrete component (rubble, aggregate) |

Semantics: **what the component was** in its previous life. The reuse function is a design decision
made in design tools outside CSC (decision 7.11) and is never recorded here.

> CPR: the *declared use* (Art 3(22), Annex V 1(c)) is fixed by the manufacturer at placing on
> the market --- i.e. at export/design time, never on the identity. `original_function` feeds the
> Annex VII product family (section 10.3) and the BIM interoperability requirement (Art 75(2)(a)).

### 2.2 `shape_class` (snapshot, derived)

| value | definition | typical `original_function` |
|---|---|---|
| `linear` | one dominant extent | IfcBeam, IfcColumn, IfcMember, IfcPipeSegment, IfcDuctSegment |
| `planar` | two dominant extents | IfcPlate, IfcSlab, IfcWall, IfcWindow, IfcDoor, IfcRailing |
| `block` | three comparable extents, box-like | bricks, blocks, footings |
| `irregular` | no primitive fits | CscDebris, stone |
| `composite` | several distinct bodies / branching | IfcDiscreteAccessory, IfcStair, assemblies |

`composite` cannot be derived; it is always assigned.

### 2.3 Proxy primitives

`box`, `prism`, `cylinder`, `hull`. Definitions in Appendix B.

### 2.4 Fit methods

`authored` (human-modelled, no source), `obb` (minimum-volume oriented box, `trimesh`; was `pca_obb`, decision 7.10), `ransac`,
`lsq` (least-squares refinement), `hull` (deterministic convex hull).

### 2.5 Evidence methods and source tiers

| `method` | tier | instrument? | payload |
|---|---|---|---|
| `rebound_hammer` | `ndt` | yes | A.1 |
| `core_compression` | `destructive` | yes | A.2 |
| `archival_document` | `archival` | no | A.3 |
| `visual_inspection` | `visual` | no | A.3 |
| `era_heuristic` | `heuristic` | no | A.3 |
| `manufacturer_datasheet` | `archival` | no | A.3 |
| `reinforcement_layout` | by `basis`: `drawing` --> `archival`, `scan` --> `ndt`, `exposed` --> `visual` | --- | A.4 (decision 7.8) |

Future instrumental methods are one `EvidenceMethodSpec` each (section 4.5): ultrasonic pulse
velocity (EN 12504-4), carbonation depth by phenolphthalein (EN 14630), cover meter / rebar
scanning (prEN 12504-5:2023, draft; BS 1881-204), half-cell potential (ASTM C876), pull-off (EN 1542), chloride content,
moisture, weighing, dimensional survey, hardness / Windsor probe, timber moisture and grading,
steel coupon tensile tests. Several are non-destructive and repeatable; several produce a depth
profile rather than a scalar --- the envelope must hold scalar, multi-reading and small-series
results without a new collection per method.

Tier base confidences (policy constants, `vocab.py`):

| tier | base |
|---|---|
| `destructive` | 0.90 |
| `ndt` | 0.60 |
| `archival` | 0.40 |
| `visual` | 0.30 |
| `heuristic` | 0.20 |
| `inherited` | parent confidence x `INHERIT_K` (0.80) |

### 2.6 Quantities

Each quantity carries: canonical unit (UCUM), value kind, **scope**, and its own tier ranking.

**Scope** decides which fold target receives it (section 4.4): `identity` --- a fact about the physical
material, true regardless of state (folded from *all* published evidence into
`identity.properties`); `snapshot` --- a fact about one state (folded from evidence whose resolved
context is that snapshot into `snapshot.properties`).

| `quantity` | unit | kind | scope | tier ranking (highest first) |
|---|---|---|---|---|
| `compressive_strength` | `MPa` | scalar | identity | destructive, ndt, archival, visual, heuristic |
| `compressive_strength_in_situ` | `MPa` | scalar | identity | destructive, ndt, archival, heuristic |
| `rebound_number` | `1` | scalar | identity | ndt |
| `q_value` | `1` | scalar | identity | ndt |
| `density` | `kg/m3` | scalar | identity | destructive, ndt, archival, heuristic |
| `rebar_diameter` | `mm` | scalar | identity | destructive, ndt, archival, visual, heuristic |
| `rebar_spec` | --- | categorical | identity | destructive, archival, ndt, heuristic |
| `concrete_class` | --- | categorical | identity | destructive, archival, ndt, heuristic |
| `steel_grade` | --- | categorical (`S235`, `S275`, `S355`, `S460`, `other`; EN 10025) | identity | destructive, archival, ndt, heuristic (decision 8.107) |
| `cover_depth` | `mm` | scalar | identity | ndt, destructive, archival |
| `exposure_class` | --- | categorical (EN 206: X0, XC1--XC4, XD1--XD3, XS1--XS3, XF1--XF4, XA1--XA3) | identity | archival, heuristic --- decision 8.44 |
| `chloride_content` | `%` (by mass of cement) | scalar | identity | destructive, archival --- decision 8.44 |
| `elastic_modulus` | `GPa` | scalar | identity | destructive, archival, heuristic --- decision 8.44 |
| `mass` | `kg` | scalar | **snapshot** | destructive, ndt, heuristic |
| `carbonation_depth` | `mm` | scalar | snapshot | destructive, ndt, visual |
| `spalling` | --- | ordinal 0--3, severity | snapshot | visual, ndt --- applies to mineral |
| `cracking` | --- | ordinal 0--3, severity | snapshot | visual, ndt --- applies to mineral, polymer, bio-based, bituminous |
| `corrosion` | --- | ordinal 0--3, severity | snapshot | visual, ndt --- applies to metal, reinforced mineral |
| `moisture_content` | `%` | scalar | snapshot | ndt, destructive |
| `crack_width` | `mm` | scalar | snapshot | visual, ndt --- the widest crack, crack gauge or microscope (decision 8.44); `cracking` stays the severity |
| `condition_grade` | --- | ordinal 0--3, **3 = good** | snapshot | visual --- **overall visual grade, any material** (decision 7.9): 3 good, 2 average, 1 poor, 0 unusable as is. The wizard's optional inspection step records only this. |

**Findings vs. overall grade (decision 7.9).** Findings (`spalling`, `cracking`, `corrosion`) are
severities, 0 none ... 3 severe; the inspection form offers only those whose material group matches
the component (section 2.10 `group`). `condition_grade` keeps the 0.5 direction (higher = better). The UI
**condition badge** = the snapshot's folded `condition_grade` if present, else `3 - max(finding
severity)`; no inspection --> "not assessed". More material-specific findings (chipped edges,
surface wear, rot, residue) are additive vocabulary rows --> deferred (6.8).

`mass` is **snapshot-scoped** (decision 6.13): moisture, damage, removed fixings and core holes
change mass without creating a new identity (a core hole creates no snapshot either, 1.5 --- the
as-of fold picks up post-coring weighings by time). `density` stays identity-scoped (material).

Units are UCUM codes, stored as-entered plus canonical (server converts).

> CPR: each quantity is a candidate *essential characteristic* (Art 3(7), Annex I basic
> requirements --- e.g. compressive strength --> Annex I 1 structural integrity). The 19 `env_*`
> quantities proposed in section 10.3 are Annex II verbatim, which is EN 15804+A2's 13 core + 6
> additional indicators (section 10.6). A future column `cpr_essential_characteristic` carries the
> mapping (section 10.5 item 5).

### 2.7 Timestamp precision

`exact | day | month | year | unknown` --- extends the existing `ALLOWED_MANUFACTURED_PRECISIONS`
with `day`. (CPR: the CE mark carries only the *year* of deinstallation, Art 18(2)(a) --- `year`
precision is a legitimate, expected value for `origin.at`.) Applies to `manufactured_at`,
`origin.at`, `exit.at`, `effective_from`, `observed_at`, `sampled_at`.

### 2.8 `origin.kind` (identity)

How the component entered circulation (section 3.1.1). The distinction matters regulatorily: only a
deinstalled component can be a CPR *used product*; demolition output is waste until end-of-waste;
production residue is a by-product question, not a reuse one.

| value | label | definition | regulatory reading |
|---|---|---|---|
| `deinstallation` | Deinstalled | removed from a construction work in which it had been installed | CPR *used product* candidate, Art 3(20); `origin` = Annex V 1(h) |
| `demolition` | Recovered from demolition | recovered from demolition output, not individually deinstalled | waste until end-of-waste, WFD 2008/98/EC Art 6; not a CPR used product until then |
| `offcut` | Production offcut | residue of a fabrication process, never installed (e.g. the Corian offcuts from Rosskopf + Partner) | WFD Art 5 *by-product* candidate; never a used product (Art 3(20) needs prior installation) |
| `surplus` | Surplus | unused whole product: overstock, returns, site leftovers; never installed | a new product, not a used one |
| `unknown` | Unknown | provenance not recorded | none claimable |

### 2.9 `exit.kind` (identity)

How the component left circulation (section 3.1.3).

| value | label | physical component | terminal? | notes |
|---|---|---|---|---|
| `split` | Split | ceased to exist as this identity | yes | server-set when a child's first snapshot is published (8.8); children via lineage |
| `merged` | Merged | ceased to exist as this identity | yes | server-set like `split` when the child has >1 parent (8.8) |
| `installed` | Installed | exists, in a construction work | no --- re-entry allowed | reuse accomplished; `construction_work` optional (where it went). A later deinstallation starts a new CPR life (Art 3(53)) |
| `recycled` | Recycled | material recovered, not the component | yes | crushed to aggregate, melted, ... |
| `disposed` | Disposed | landfilled / waste | yes | |
| `returned` | Returned | exists, left CSC custody | no | back to owner / supplier |
| `lost` | Lost | unknown | no | whereabouts not recorded |

---

### 2.10 `material` (identity --- decision 6.10)

Three fields on the identity:

```jsonc
"material": "mineral_composite",          // FK --> materials._id; generic name, never a brand
"material_class": "17 02 03",             // DERIVED from the material's default class; overridable
"material_class_source": "derived" | "assigned",
"trade_name": "Corian" | null             // free text: brand / product name
```

**External axis: EU List of Waste (LoW), chapter 17 "Construction and demolition wastes"**
(Commission Decision 2000/532/EC as amended by 2014/955/EU). Chosen over Uniclass 2015 Ma
(v1.1, July 2026), which has no current codes for fired clay/ceramics, no autoclaved aerated
concrete, no acrylic/solid surface, and wood only by species. LoW is EU law, is what EU
pre-demolition audits record, links to `origin.kind: demolition` / end-of-waste (WFD), and matches
the material groups of Level(s) 2.1. It is a *class*; the specific material is CSC's. Uniclass is
kept as an optional second mapping column where a current code exists.

**Why overridable:** LoW 17 01 separates by product form, not only material (fired clay: bricks
17 01 02, roof tiles 17 01 03). The material's `default_class` is the common case; a moderator
assigns the other (`material_class_source: assigned`, never overwritten by recompute).

**Hazardous entries (`*`) are never derived** from the material: 17 03 01* (asphalt with coal
tar), 17 02 04* (treated wood), 17 06 05* (asbestos), 17 01 06*, 17 06 03*, ... require evidence
(PAH test, treatment class, asbestos survey). `material_class` is the non-hazardous default until
such evidence exists; the evidence quantities that switch it are **deferred** (additive, 6.8).

**Storage:** a `materials` collection `{_id, label, group, default_class, uniclass, notes,
retired, merged_into}` (lifecycle: decision 8.35),
seeded from code (`vocab.py`), extendable by admin via `/admin` --- every entry must carry a
`default_class`. This ends the merge-vocab pattern entirely (section 2 extension policy).

Seed list. **Codes verified 2026-09-28** against chapter 17 as transposed verbatim by the German
AVV (Anlage, gesetze-im-internet.de/avv; EUR-Lex blocks scripted access): every code below exists
with the wording assumed. The LoW classifies *waste streams*, so for five materials the fit is a
judgement, noted in the table --- all are overridable (`material_class_source: assigned`).

| `_id` | label | group | `default_class` (LoW) | Uniclass |
|---|---|---|---|---|
| `concrete` | Concrete | mineral | 17 01 01 | Ma_40_19 |
| `autoclaved_aerated_concrete` | Autoclaved aerated concrete | mineral | 17 01 01 (AAC is a concrete, EN 771-4; some disposers demand 17 01 07 for its sulfate content) | --- |
| `fired_clay` | Fired clay (brick, roof tile) | mineral | 17 01 02 (roof tile --> assign 17 01 03) | --- |
| `calcium_silicate` | Calcium silicate (sand-lime) | mineral | 17 01 02 (EN wording "bricks" covers calcium-silicate bricks; German "Ziegel" reads as fired clay --- assign 17 01 07 where local practice requires) | --- |
| `ceramic` | Ceramic (tiles, sanitary ware) | mineral | 17 01 03 | --- |
| `natural_stone` | Natural stone | mineral | 17 05 04 ("soil and stones" --- the only stone entry; its sub-chapter is excavation-oriented) | Ma_40_84 |
| `mineral_mixture` | Mixed mineral (concrete/brick/ceramic) | mineral | 17 01 07 | --- |
| `gypsum` | Gypsum (plasterboard, blocks) | mineral | 17 08 02 | --- |
| `glass` | Glass | mineral | 17 02 02 | Ma_40_35 |
| `steel` | Steel | metal | 17 04 05 | Ma_40_52_83 |
| `stainless_steel` | Stainless steel | metal | 17 04 05 | Ma_40_52_83 |
| `cast_iron` | Cast / wrought iron | metal | 17 04 05 | --- |
| `aluminium` | Aluminium | metal | 17 04 02 | --- |
| `copper` | Copper, bronze, brass | metal | 17 04 01 | --- |
| `zinc` | Zinc | metal | 17 04 04 | Ma_40_52_99 |
| `lead` | Lead | metal | 17 04 03 | Ma_40_52_47 |
| `timber` | Solid timber | bio-based | 17 02 01 | Ma_60_97 |
| `engineered_timber` | Engineered timber (glulam, CLT, LVL) | bio-based | 17 02 01 | --- |
| `wood_based_panel` | Wood-based panel (plywood, OSB, particleboard, MDF) | bio-based | 17 02 01 | --- |
| `bamboo` | Bamboo | bio-based | 17 02 01 (a grass, handled as wood) | --- |
| `straw_hemp` | Straw / hemp / other plant fibre | bio-based | 17 06 04 (as insulation; otherwise assign 17 09 04) | --- |
| `mineral_composite` | Mineral composite (acrylic solid surface) | polymer | 17 02 03 | --- |
| `acrylic` | Acrylic (PMMA) | polymer | 17 02 03 | --- |
| `polycarbonate` | Polycarbonate | polymer | 17 02 03 | Ma_60_65_12 |
| `pvc` | PVC | polymer | 17 02 03 | Ma_60_65_96 |
| `polyethylene` | Polyethylene | polymer | 17 02 03 | Ma_60_65_28 |
| `asphalt` | Asphalt | bituminous | 17 03 02 | Ma_40_19_04 |
| `bitumen_membrane` | Bituminous membrane | bituminous | 17 03 02 | --- |
| `mineral_wool` | Mineral wool insulation | insulation | 17 06 04 | --- |
| `polymer_foam` | Polymer foam insulation (EPS, XPS, PUR/PIR) | insulation | 17 06 04 | --- |
| `mixed` | Mixed / composite component | other | 17 09 04 | --- |
| `unknown` | Unknown | other | 17 09 04 | --- |

Multi-material components (Annex IV 1.2(e) "main materials", plural) --> `secondary_materials[]`,
**deferred** (additive, 6.8). Until then `material` is the main material.

### 2.11 Connections and circularity classes (decision 8.38)

From the DGNB Building Resource Passport v1.3 (June 2026, sheet 5-Circularity), the scale DIN
SPEC 91484 names for connection type and dismantlability. CSC stores the class, never DGNB's
example factor (that depends on the DGNB circularity standard).

`dgnb_class` (detachability and material separability alike):

| value | detachability (DGNB) | material separability (DGNB) |
|---|---|---|
| `optimised` | loose / click connection, very low effort, no tools, removable without damage | no tools, easily accessible, mono-material, fully circular |
| `improved` | inserted / plugged / screwed in, low effort, simple tools, removable without damage | with tools, additional effort, accessible without damage |
| `standard` | permanently installed (nail / bolt), medium effort, standard tools, mainly removable | tools / chemicals, accessible with damage, almost fully circular |
| `limited` | permanently installed (soldering, foam, sealing), high effort, special tools | very complex, time-consuming separation |
| `problematic` | permanently installed (adhesive / welded), extremely complex, special tools | not economically feasible, inaccessible |
| `not_assessable` | assessment not possible, or cannot be dismantled | assessment not possible, or not separable by origin |

`connection_type` (multi-valued): DGNB's connection words `loose`, `click`, `inserted`,
`plugged`, `screwed`, `nailed`, `bolted`, `soldered`, `foamed`, `sealed`, `adhesive`, `welded`,
plus `cast_in` (monolithic concrete) and `grouted`, which DGNB lacks, and `other`, `unknown`.

`construction_method` (DIN SPEC 91484 Table 1): `monolithic` | `prefabricated` | `mixed` | `unknown`.

Postponed (user, 8.38): a reuse verdict, using DGNB's material recovery potential scale (reuse,
closed-loop recycling, ..., disposal) --- the DIN SPEC 91484 "potential reutilization
possibility".

## 3. Documents

Conventions unchanged from 0.5: `_id` = UUID string; timestamps ISO-8601 UTC strings with `Z`;
`etag` = sha256 over canonical JSON excluding `etag`/`lastmodified`; Pydantic v2 models with
`populate_by_name`; `extra = "ignore"` on envelopes, **`extra = "forbid"` on typed payloads**.

### 3.1 `component_identities`

```jsonc
{
  "_id": "uuid",                             // CPR: batch / serial number --- Art 22(5), Annex V 1(a); section 10.2
  "catalog_number": 42,                      // unchanged: monotonic, never recycled
                                             // CPR: unique identification code of the product type --- Art 22(5), Art 18(2)(d), Annex V 1(a); section 10.2
  "original_function": "IfcBeam",            // section 2.1 --- REPLACES `type`
                                             // CPR: input to product family (Annex VII) and BIM interoperability (Art 75(2)(a)); section 10.3
  "material": "concrete",                    // section 2.10 --- FK --> materials; controlled, admin-extensible
  "material_class": "17 01 01", "material_class_source": "derived" | "assigned",   // section 2.10 --- EU List of Waste ch. 17
  "trade_name": "..." | null,                  // section 2.10 --- brand / product name (e.g. "Corian")
  "manufacturer": "..." | null,                // free text (DIN SPEC 91484 Table 2); inheritable (8.38)
  "connection_features": "..." | null,         // anchors, cast-in plates, holes on the component itself (8.38); not inherited
  "material_separability": { "class": "<dgnb_class>", "assessed_by": [ /* actor */ ], "note": "..." | null } | null,   // section 2.11; inheritable
                                             // CPR: "main materials used" --- Annex IV 1.2(e); input to product family (Annex VII)
  "dataset": "beyond_debris",                // FK --> datasets._id (section 3.6); no longer a free string
  "manufactured_at": "...", "manufactured_precision": "year",
  "origin": {                                // section 3.1.1 --- REPLACES salvage_source + salvaged_at (decision 6.1)
                                             // CPR: when kind == deinstallation this IS "date and place of the latest deinstallation" --- Annex V 1(h);
                                             //      year of deinstallation on the CE mark --- Art 18(2)(a); life cycle of a used product starts here --- Art 3(53);
                                             //      deinstallation *process* on request --- Art 21(3)
    "kind": "deinstallation" | "demolition" | "offcut" | "surplus" | "unknown",   // section 2.8
    "planned": false,                        // decision 8.104: true = in place, the origin has not happened yet (section 3.1.6); absent = false
    "at": "..." | null, "at_precision": "day",
    "place": { "name": "...", "address": "...", "location": { "lat": ..., "lon": ... } | null } | null,
    "construction_work": { "name": "...", "identifier": "..." | null, "year_built": 1968 | null, "use": "..." | null,
                           "construction_method": "monolithic" | "prefabricated" | "mixed" | "unknown" | null } | null,
    "position_in_work": "..." | null,         // where in the works, e.g. "3rd floor, axis B/4, slab S12" (8.38)
    "connection_types": ["bolted", "grouted"], // section 2.11 (8.38)
    "detachability": { "class": "<dgnb_class>", "assessed_by": [ /* actor */ ], "note": "..." | null } | null,   // section 2.11
    "method": "..." | null,
    "performed_by": [ /* actor section 3.3.1 */ ],
    "notes": "..." | null
  },
  "parent_identities": ["uuid"] | null,      // CPR: key parts / kits lineage --- Art 3(16), 3(17), Art 76(2)(a)(vii)
  "inherited_fields": ["origin", "manufactured_at", "material", "trade_name", "original_function"],   // section 3.1.2; server-maintained, [] for roots
  "inherited_from": "uuid" | null,           // section 3.1.2; the parent the listed fields mirror
  "exit": {                                  // section 3.1.3 --- REPLACES consumed_at (decision 6.3); null = in circulation
                                             // CPR: retention --- the identity stays available after exit, 25 y / >=10 y, Art 75(2)(i); soft end-of-life only
    "kind": "split" | "merged" | "installed" | "recycled" | "disposed" | "returned" | "lost",   // section 2.9
    "at": "...", "at_precision": "day",
    "construction_work": { /* as origin */ } | null,
    "notes": "..." | null,
    "recorded_by_user_id": "uuid" | null,    // server-set; null when set by the server (split/merge)
    "manual_at": "..." | null, "manual_by_user_id": "uuid" | null   // a hand-set split the server took over keeps its date and author (8.34)
  } | null,
  "past_cycles": [ { "origin": { ... }, "exit": { ... } } ],   // section 3.1.3; append-only, server-written on re-entry
  "withdrawn": { "at": "...", "by_user_id": "uuid", "reason": "...", "duplicate_of": "uuid" | null } | null,   // section 3.1.4 --- record-level tombstone
  "reserved": "", "is_public": false,        // CPR: tiered access, public tier --- Art 75(2)(c), 76(2)(e--f), 78(f)
  "current_snapshot_id": "uuid" | null,      // null while unpublished, or when no published snapshot is left (I3b, 8.17)

  "properties": {                            // DERIVED section 4.4 --- never written by clients
                                             // CPR: declared performances per essential characteristic (value / level / class, or NULL) --- Annex V 9(a--b), Art 3(6--7), 3(13--14);
                                             //      projection rule (conservative bound) in section 10.3; environmental characteristics Annex II via `env_*` quantities
    "compressive_strength": {
      "range": [36.2, 40.1], "unit": "MPa",
      "confidence": 0.95, "source": "destructive",   // n=4, all verified: (1 - 0.10 x 4^-0.5) x 1.0
      "n": 4, "evidence_ids": ["..."],
      "inherited_from": null,                 // or [parent ids] (merges: several)
      "derived_at": "..."
    }
  },
  "properties_version": 1,                   // fold-rule version that produced `properties`

  "attributes": {},                          // kept; migration empties the three ad-hoc keys (section 8)
                                             // capture metadata lives on the SNAPSHOT (section 3.2, decision 7.7) --- a re-scan has its own
  "created_by_user_id": "uuid",              // NEW (decision 8.9): the creator --- may edit metadata while the identity is unpublished (section 3.1.5)
  "created": "...", "lastmodified": "..."
}
```

Removed: `type`, `salvage_source`, `salvaged_at`, `consumed_at`; `material` becomes an FK.
Added: `original_function`, `material_class(+_source)`, `trade_name`, `manufacturer`,
`connection_features`, `material_separability`, `origin`, `exit`,
`past_cycles`, `inherited_fields`, `inherited_from`, `withdrawn`, `properties`,
`properties_version`, `created_by_user_id`.

#### 3.1.1 `origin` --- how the component entered circulation

One block per identity, describing its **latest** origin: the event that took it out of its
previous context (a building, a demolition, a production line, a stock) and made it available
for reuse. Authored, not derived. Replaces the 0.5 free-text `salvage_source`, which in the data
mixed an organisation, an address, a place and a stray note in one string.

| field | meaning | applies to `kind` |
|---|---|---|
| `kind` | section 2.8 --- decides which regulatory reading applies | all |
| `at` / `at_precision` | when the component left its previous context (deinstalled, recovered from demolition, cut off, taken from stock). Precision per section 2.7; `year` is legitimate (CE mark carries the year only, CPR Art 18(2)(a)) | all |
| `place` | where that happened: `name`, postal `address`, optional `location` | all |
| `construction_work` | the **works** it left --- never the company (that is `performed_by`). CPR Art 3 sense: "buildings and civil engineering works ... including ... roads, bridges, tunnels". `name` (e.g. "Lichtwiese Campus Infrastructure --- pedestrian bridge"), `use` (e.g. "pedestrian bridge"), `year_built`; `identifier` is free-form now, intended for a digital-building-logbook or cadastral id (EPBD, section 10.6) | `deinstallation`, `demolition` only (I16) |
| `position_in_work` | where in the works the component sat (floor, axis, element mark); a drawing goes in as an `archival_document` (8.38) | `deinstallation`, `demolition` |
| `connection_types` | how it was fixed in the works (section 2.11) | `deinstallation`, `demolition` |
| `detachability` | DGNB class of how it could be released from the works, with who assessed it (section 2.11) | `deinstallation`, `demolition` |
| `method` | free text: how it was deinstalled / recovered --- the Art 21(3) "process of deinstalling" | all; expected for `deinstallation` |
| `performed_by` | actors (section 3.3.1): deinstaller, demolition contractor, fabricator that produced the offcut, stockist | all |
| `notes` | anything that fits nowhere else | all |
| `planned` | `true` while the component is **in place**: identified in its works, not yet deinstalled; `at` is then the planned date or null. Cleared by the deinstall act (section 3.1.6, decision 8.104) | `deinstallation`, `demolition` |

`origin` is `null` only on identities created without any provenance; migration never produces
`null` (it writes `kind: unknown`). CPR export: Annex V 1(h) is filled from `origin` **iff**
`kind == "deinstallation"`; otherwise the field is emitted empty and `kind` is carried as a note
(section 10.3).

#### 3.1.2 Lineage inheritance (split / merge children)

A cut does not change a component's past. The **inheritable fields** --- `origin`,
`manufactured_at` + `manufactured_precision` (one unit), `material` + `material_class` +
`material_class_source` (one unit, decision 8.32), `trade_name`, `manufacturer`,
`material_separability` (8.38), `original_function` --- are
materialized on the child by the **server**, never copied by clients. `dataset` is not inheritable.

- **Create** with `parent_identities`: each inheritable field *absent* from the payload is copied
  from the parent; its name goes into `inherited_fields`, the parent id into `inherited_from`.
  A field present in the payload is the child's own (not listed).
- **Parent PATCH** of an inheritable field: propagates to every descendant (recursive, breadth-
  first down `parent_identities`) whose `inherited_fields` still lists it, in the same request ---
  across datasets, with no role needed in the child's dataset; each child's timeline records
  "<field> changed by parent CSC-<n>" (decision 8.31).
- **Child PATCH** of a listed field: removes it from `inherited_fields` --- the child now owns it.
  (Re-inheriting = PATCH `inherited_fields` to add it back; server re-copies.)
- **Merge** (>1 parent): a field is inherited only if all parents hold equal values (`origin`:
  equal `kind`, `planned`, `at` + precision, `place`, `construction_work`; actors united, notes joined ---
  decision 8.33); otherwise it
  stays unset (`origin.kind: unknown`, `manufactured_precision: unknown`) and must be assigned.
  `inherited_from` is then the first parent.
- Same pattern as property inheritance (section 4.4, decision 2.4) and `shape_class_source`: flat,
  queryable fields that cannot go stale because the server owns the propagation.

#### 3.1.3 `exit` --- how the component left circulation

The counterpart of `origin`. `exit == null` means the component is in the catalogue's circulation
(available, reservable). Replaces 0.5 `consumed_at`, which conflated a component that no longer
exists (split, recycled) with one that exists elsewhere (installed, returned).

- **Split / merge are server-derived from published children (decision 8.8).** Creating a child
  (an identity with `parent_identities`) changes nothing on the parent: while the child's v0 is a
  draft or pending, the parent stays in circulation and shows "a cut from this component is awaiting
  review". **Publishing the child's first snapshot** sets each parent's `exit = {kind: split |
  merged, at: <earliest effective_from over the parent's published children>, recorded_by_user_id:
  null}` (`merged` when the child has >1 parent) and clears the parent's reservation. **Not for a batch**: a draw only lowers `remaining`; the batch's `split` follows at `remaining == 0` (section 3.1.6). The server
  keeps it true: a moderator edit of that `effective_from` moves `exit.at`; withdrawing the last
  such child **identity** (the cut was recorded by mistake) clears the server-set exit.
  Withdrawing a child's *snapshot* does not: a child counts once it has ever been published (a
  `published` or `withdrawn` snapshot, the 8.9 test), because the cut happened. A client-set `split` without catalogued children is
  legal ("cut up, components not recorded") and is never touched by this rule.
- **Which parents can be cut (decision 8.34)**: published, not withdrawn, and either in
  circulation or already split / merged. `installed` / `returned` / `lost` parents re-enter
  first; `recycled` / `disposed`, withdrawn and unpublished parents are refused (409). Checked at
  child create and again at the child's first publish. A hand-set `split` accepts children and
  becomes server-derived with the first published child (`at` = the earlier date); no other
  authored exit is ever overwritten.
- **Everything else is authored**: `POST /identities/{id}/exit` (`moderator(D)`, section 7.0) with the block.
  `construction_work` only for `kind == installed` (I18).
- **Re-entry** (an `installed` or `returned` component comes back, e.g. from a temporary pavilion):
  `POST /identities/{id}/reenter` with a new `origin`. The server appends `{origin, exit}` to
  `past_cycles`, clears `exit`, writes the new `origin`. Evidence dated inside an archived gap
  resolves to `after_exit` (section 4.1); the next snapshot defaults to the new `origin.at` (8.19). `split`, `merged`, `recycled`,
  `disposed` are terminal --- re-entry is rejected (the physical component no longer exists as this
  identity). `past_cycles` is never client-writable.
- **Reservation** is only possible with `exit == null` (0.5 rule, unchanged); in-place components can be reserved (8.104).
- **Exit from in place** (8.104): `recycled`, `disposed`, `lost` are allowed while `origin.planned`; `installed`,
  `returned` are refused (409), since the component never left its works.
- **Batches** (8.105): a drawn child does not split its batch; the batch gets the server-set `split` only when
  `remaining` reaches 0 (section 3.1.6).

#### 3.1.6 In place, deinstall, batches and draws (decisions 8.104, 8.105)

**In place.** `origin.planned == true`. Counts as in circulation (`exit == null`): listed by default with a badge,
reservable. Circulation filter: `active` (no exit) with the sub-values `in_place` (`origin.planned`) and
`deinstalled` (not planned; web label "Not in place", since it also holds offcuts, surplus and unknown origins, 8.115), and `exited`. The v0 of an in-place component starts at its survey date, not at `origin.at`.

**Deinstall** --- `POST /identities/{id}/deinstall {at, at_precision, method?, performed_by?, notes?, kind?}`,
`moderator(D)`: sets `planned: false`, writes the given fields into the existing origin (`kind` may switch
`deinstallation` <--> `demolition`), keeps the reservation, creates no snapshot; the timeline shows "Deinstalled" at
`at`. `POST /identities/{id}/undo-deinstall` restores `planned: true` only while no snapshot `effective_from` and no
evidence valid time lies after `at`, and only when `at` is set and the latest origin change was the deinstall act (else 409; a moderator PATCHes the origin; 8.115). CPR Annex V 1(h) is filled only when
`kind == deinstallation` and not planned (section 10.3).

**Batch.** An identity whose current snapshot has `quantity > 1`: homogeneous elements (same type, material, nominal
size; one proxy describes each). `snapshot.quantity` is the recorded batch size and stays frozen.
`remaining = quantity - sum(quantity of the published children drawn from it)` is derived and served on the
identity read. **Draw** = creating a child with the batch as its only parent and a `quantity` <= `remaining` (else
409, checked at create and at the child's first publish). The child inherits as any child (section 3.1.2); its v0
copies the batch's authored proxy unless it states a size or carries a scan; the batch's evidence is not copied.
At `remaining == 0` the server sets the batch's `exit = {kind: split, at: <latest draw effective_from>}`;
withdrawing a drawn child recomputes `remaining` and clears that exit if it was server-set. Reservation is
whole-identity: to hold part of a batch, draw a sub-batch; while a batch is reserved, only the reserving user or
`moderator(D)` draws from it (409 otherwise). A merge never takes a batch as a parent (409). Later snapshots keep
the batch's `quantity`; a correction may change it, but not below the drawn sum (I32). The `remaining` check is
atomic, so concurrent draws cannot overdraw. **Deinstalling a batch** (or any parent) propagates like a parent
PATCH of `origin` (section 3.1.2) to the descendants that still inherit `origin`, and each child's timeline
records it; a component deinstalled on its own owns its origin and is not touched. Undo propagates the same way
(decision 8.110).

**The moment of the cut** is the child's first snapshot's `effective_from` (valid time, section 4.1).
`manufactured_at` is never the cut date: it is when the *material* was made, inherited from the
parent. (0.5 GH wrote the child's creation timestamp into `manufactured_at` --- migration section 8
step 10b.)

#### 3.1.4 Withdrawal, redaction, purge (decision 6.4)

Retention rule (CPR Art 75(2)(i), 78(h); EN 18221): **nothing that was ever `published` is
hard-deleted.**

| record | "delete" means | effect |
|---|---|---|
| evidence, snapshot in `draft\|pending\|rejected` | hard delete (+ files) | gone; never public |
| evidence, snapshot `published` | `POST .../withdraw {reason}` --> `status: withdrawn` | out of default lists, fold, public tier, promotion (`current_snapshot_id` cannot point at it: withdrawing the current snapshot falls back to the latest remaining published, non-superseded one --- a named replacement is optional --- or, if none remains, sets `current_snapshot_id = null`: identity out of default lists, `/id` shows "no current state"); retrievable by id as a **tombstone** outside the dataset (below); files kept, members only. `POST .../reinstate` reverses. |
| identity never published | `DELETE /identities/{id}` | hard delete, as 0.5 (reject a new v0) |
| identity ever published | `POST /identities/{id}/withdraw {reason, duplicate_of?}` | `identity.withdrawn = {at, by_user_id, reason, duplicate_of}`; hidden everywhere by default; `GET /identities/{id}` returns it with the tombstone; with `duplicate_of`, `/id/{uuid}` (section 7.5) and the component page redirect to the canonical identity (**the 0.5 hard delete was a stand-in for this**) |
| any | `?purge=1` (admin, body must repeat the id) | hard delete incl. files, then insert stub `{_id, purged_at, purged_by_user_id, reason}` in `purged_records`; every GET on that id --> **410 Gone** |
| personal data in actors | `POST /actors/redact {user_id \| name+organization}` (admin; GDPR Art 17) | in every evidence/origin/exit actor: `name`, `email`, `orcid` --> null, `redacted_at` set; `organization` kept. Files are not reached: the response lists the attachments of records naming the person (`performed_by`, `recorded_by`, `uploaded_by`) as a moderator worklist --- add a redacted copy, remove the original with reason `gdpr` (blanks the tombstone's `name`; `sha256` kept) (decision 8.13) |

```jsonc
"withdrawn": { "at": "...", "by_user_id": "uuid", "reason": "...", "duplicate_of": "uuid" | null } | null
```

**Who sees a withdrawn record (decision 8.17)** --- the same rule for identities, snapshots and
evidence. Members of D and `admin`: the full record, its files and the reason. Everyone else who
can see the component (section 3.6): **200 with a tombstone** --- `_id`, kind, `version` (snapshots),
`status: withdrawn` (identity: `withdrawn.at`), the withdrawal date, and a link to the identity's
current snapshot or to `duplicate_of`. The reason is never shown outside D (it may name the
problem, e.g. a person in a photo); files of withdrawn records are served to members only; the
public timeline shows "v2 --- withdrawn (date)". **410** is only for purged records. The
snapshots and evidence of a withdrawn identity are projected the same way (tombstones outside D),
whatever their own status.

The tombstone body (every JSON read of the record answers 200 with it; file routes answer 403):

```jsonc
{ "_id": "uuid", "kind": "identity" | "snapshot" | "evidence", "status": "withdrawn",
  "withdrawn_at": "...", "version": 2 | null, "catalog_number": 412,
  "identity_id": "uuid", "current_snapshot_id": "uuid" | null, "duplicate_of": "uuid" | null }
```

Snapshot lists and the lineage graph show a withdrawn snapshot outside D as a bare row (version,
dates, `status: withdrawn`, no name); the passport leaves it out.

**Implementation notes (P3).** Withdrawing a component that other withdrawn components name as their
`duplicate_of` needs a `duplicate_of` of its own, and those followers are re-pointed to it (I19
stays flat); without one the request is refused (409). Purge (`DELETE /identities/{id}?purge=1`,
`DELETE /snapshots/{sid}?purge=1`; admin; body `{confirm_id, reason}`) refuses a component that other
components name as parent or `duplicate_of`, and the current snapshot (promote or withdraw first); it
writes one `purged_records` stub per removed id (identity, its snapshots, its evidence).

#### 3.1.5 Unpublished identity (decision 8.9)

An identity is **unpublished** until its first snapshot is published --- derived, never stored: no
snapshot of it has ever had `status` `published` / `withdrawn` (the same test as I19). While
unpublished:

- **Editing:** `created_by_user_id` and `moderator(D)` may PATCH all identity metadata (`origin`,
  `material`, `trade_name`, `original_function`, `manufactured_at`, ...). After the first publish:
  `moderator(D)` only (section 7.0).
- **Visibility:** as a draft --- the creator and `moderator(D)`; never in lists, the map, `/id/{uuid}`
  or the public tier. Hard delete stays allowed (I19).
- **Evidence:** may be created and submitted (e.g. the wizard's optional inspection step, 7.9);
  **publishing it is refused until the identity is published** (409 "publish the component
  first", I26). The moderation queue shows such evidence next to the v0 it belongs to, so both are
  published in one pass.

Migration: `created_by_user_id` = the `added_by_user_id` of the identity's v0 (step 1c); every
260916 identity is already published.

### 3.2 `component_snapshots`

```jsonc
{
  "_id": "uuid", "identity_id": "uuid", "version": 2,
                                               // `virtual` REMOVED (decision 7.12): every snapshot is a state that existed
  "status": "draft" | "pending" | "published" | "rejected" | "withdrawn",   // REPLACES validated; same lifecycle as evidence (section 3.3.3, I15)
                                             // CPR: `published` = the tier visible to all actors (Art 76(2)(e)); never hard-deleted (Art 75(2)(i)) --- section 10.4
  "status_changed_by_user_id": "uuid" | null, "status_changed_at": "..." | null,
  "status_history": [ { "from": "pending", "to": "rejected", "at": "...", "by_user_id": "uuid", "reason": "..." | null } ],   // NEW 8.30, append-only, server only
  "supersedes": "uuid" | null, "superseded_by": "uuid" | null,   // NEW section 3.2.2 --- corrections, same semantics as evidence section 3.3.4
  "name": "...",

  "effective_from": "2026-02-01T00:00:00Z",   // NEW section 4.1; always set
  "effective_from_precision": "day",

  "shape_class": "linear",                    // NEW section 4.2
  "shape_class_source": "derived" | "assigned",

  "geometry": {                              // CPR: this block is a "3D-dataset" --- Art 3(11): "shape of an object by its outer dimensions and its cavities"
    "meshes": [ { "vertices": [...], "faces": [...], "colors": [...] } ],      // unchanged
    "point_clouds": [ { "points": [...], "colors": [...] } ],                  // unchanged
    "proxies": [ /* section 3.2.1 */ ]                                                // NEW --- replaces extrusions[]; CPR: primary proxy params = "nominal dimensions" Annex V 1(d); BIM export Art 75(2)(a)
                                               // marker_points --> capture.markers (7.7); reinforcements --> evidence `reinforcement_layout` (7.8)
  },

  "capture": {                                 // NEW section 3.2.3 (decision 7.7) --- how THIS geometry was captured; replaces identity.capture
                                               // CPR: provenance of the "3D-dataset" (Art 3(11)); part of the technical documentation, Art 22(3)
    "method": "photogrammetry" | "lidar" | "structured_light" | "manual" | null,
    "device": "..." | null, "software": "..." | null, "captured_at": "..." | null, "notes": "..." | null,
    "coordinate_system": { "name": "DDU robot gripper marker plane", "description": "..." } | null,   // what the stored coordinates are relative to
    "markers": [ { "label": "blue_1", "role": "rig" | "component", "point": [x,y,z] } ],
    "fixtures": [ { "label": "end_effector", "file": "capture/<snapshot_id>/fixtures/0.ply" } ]
  } | null,

  "descriptors": { "boxscore": ..., "radial_distance_32": ..., "hks": ... },        // DERIVED, runner stage 4 (section 4.3); frame-aligned
  "properties": {                              // DERIVED section 4.4 as-of fold --- snapshot-scoped quantities only
    "spalling": { "range": [1, 2], "confidence": 0.35, "source": "visual", "n": 2, "evidence_ids": ["..."], "derived_at": "..." }
  },
  "properties_version": 1,
  "frame": { "o": [x,y,z], "x": [...], "y": [...], "z": [...] },   // DERIVED stage 1 (decision 7.10): minimum-volume box, axis convention section 4.3; REPLACES pca_frame + bbx_origin
  "bbx": [X, Y, Z],                            // DERIVED: box extents along frame x / y / z (not sorted by PCA variance)
                                               // `iframe` REMOVED (7.11): only designs gave it meaning
  "complexity": 2, "complexity_source": "derived" | "assigned",   // 0--3 ordinal, DERIVED + overridable (6.15)
  "derivation": {                              // DERIVED: what each runner stage last did (section 4.3, decision 8.46); keys frame | shape_class | proxies | descriptors | complexity | previews
    "proxies": { "version": 1, "input": "<fingerprint of what the stage read>", "at": "...", "error": null }
  },
  "fragment": false,                         // `assembly` REMOVED (never true; = shape_class composite) --- 6.13
                                               // `condition` REMOVED --- visual state is evidence (section 2.6, section 8 step 6b)
  "color": [r,g,b], "location": {"lat":...,"lon":...},
  "notes": "...", "quantity": 1,               // CPR: quantity > 1 is the one case where a batch shares a product type --- Art 22(5), Annex V 1(a); a batch, section 3.1.6 (8.105)
  "added_by_user_id": "...", "added_by_username": "...",
  "photo_count": 0,
  "mesh_ply_resolutions": { "0": ["reduced", "detailed"] },
  "point_cloud_files": [0],                    // DERIVED, 0.6.2: the indices of `geometry.point_clouds` whose full cloud is stored as a file (`point_clouds/<snapshot_id>/<i>.ply`); set by the upload route, removed by the delete route; absent on snapshots uploaded before 0.6.2 (8.148)
  "derivation_due": "...",                     // DERIVED, optional: a timestamp set by every write that changes a stage input (a new snapshot or correction, a PLY upload or removal, a PATCH of `geometry`, `color`, `shape_class` or `complexity`, a change of the component's `original_function`); the frequent geometry cron (`main_geometry.py --due`) reads only marked snapshots (partial index) and unsets it after a run without errors if it still holds the value read; not in the etag, not in the change log (8.136)
  "etag": "...", "created": "...", "lastmodified": "..."   // CPR: etag = integrity hash --- Art 78(h)
}
```

Removed: `geometry.extrusions`, `validated`, `condition`, `processes`, `assembly` (6.13),
`virtual` (7.12), `iframe` (7.11), `pca_frame` + `bbx_origin` (--> `frame`, 7.10),
`geometry.marker_points` (7.7), `geometry.reinforcements` (7.8). Added: `status(+_changed_*)`,
`supersedes` / `superseded_by`, `effective_from(+_precision)`, `shape_class(+_source)`,
`complexity_source`, `frame`, `geometry.proxies`, `capture` (7.7). `bbx` keeps its name with a new
meaning (extents along `frame` x / y / z).

Snapshot status semantics: `published` is what `validated: true` meant --- listable by default,
eligible for promotion to `current_snapshot_id`, on the timeline. Promotion remains a separate
act (`current_snapshot_id`), so a published snapshot need not be current. The 0.5 rule "one
pending snapshot per identity" becomes **one snapshot with `status in {draft, pending}` per
identity**. Snapshots carry no `verification` block --- geometry is a capture, not a claim.

The representation invariant becomes (section 5):

> at least one of `meshes`, `point_clouds`, or a proxy with `fit.method == "authored"`.

#### 3.2.1 Proxy entry

```jsonc
{
  "primitive": "prism",                        // section 2.3
  "role": "primary" | "part",                  // exactly one primary per snapshot
  "params": { /* Appendix B */ },
  "placement": { "o":[...], "x":[...], "y":[...], "z":[...] },   // the primitive's local axes, in stored coordinates (App. B)
  "fit": {
    "method": "authored" | "obb" | "ransac" | "lsq" | "hull",
    "source": { "kind": "meshes" | "point_clouds", "index": 0, "resolution": "original" | "reduced" | "preview" } | null,   // detail levels, 8.23
    "n_points": 184220,
    "inlier_ratio": 0.94,                      // ransac only
    "rms_mm": 2.1, "max_mm": 14.7, "p95_mm": 6.3,
    "spec_version": 1, "computed_at": "..."
  },
  "deviation_maps": {                          // null when not computed
    "resolution_mm": 5.0,
    "channels": ["distance", "normal_deviation", "occupancy"],
    "faces": {
      "+z": { "file": "proxies/<snapshot_id>/0/+z.png", "width": 400, "height": 60,
              "distance": { "scale_mm": 0.01, "offset_mm": -20.0 } }
    }
  },
  "regions": [                                 // local resolution relevance; schema slot only this release
    { "label": "east connection",
      "bounds": { "min": [x,y,z], "max": [x,y,z] },   // proxy-local AABB
      "resolution_hint": "original" | "reduced" | "proxy",   // 8.23
      "reason": "connection" | "damage" | "feature" | "other",
      "source": "assigned" | "derived" }
  ]
}
```

`fit.method == "authored"` => `fit.source == null`, no residuals, no deviation maps. `regions`
defaults to `[]`; nothing consumes it yet (section 6).

#### 3.2.2 Freeze, corrections, state changes (decision 6.6)

Generalises ADR-015 ("geometry changes drive a new version") and closes its loopholes (file
routes on published snapshots, client-writable `descriptors`, publish-before-upload).
"Before publish" below means **a draft** (author or `moderator(D)`); a **pending** record is edited
by `moderator(D)` only --- the author recalls it to draft first --- and a **rejected** one by nobody
until it is resubmitted as a draft (decision 8.18; same for evidence).

| class | fields | before publish | after publish |
|---|---|---|---|
| **frozen** --- claims about the component's state | inline `geometry.*` (meshes, point_clouds, authored proxies); mesh + point-cloud PLY files; `capture` except `capture.notes` (incl. fixture files); `fragment`, `quantity` | author / `moderator(D)` | never in place --> correction (below) |
| **overrides** | `shape_class` / `complexity` set by hand (`*_source: assigned`) | author / `moderator(D)` | `moderator(D)` in place (8.3); never overwritten by a recompute |
| **derived** --- server only | `descriptors`, fitted proxies + `deviation_maps`, `shape_class` / `complexity` when `derived`, `properties`, `frame`, `bbx`, previews, `mesh_ply_resolutions`, `point_cloud_files` | server | server, any time (crons, recompute routes). **Never accepted from a client** --- `descriptors` leaves `UpdateComponentSnapshotModel` |
| **mutable metadata** | `name`, `notes`, `location`, `color`, `photo_credit` (8.128) | author / `moderator(D)` | `moderator(D)` in place |
| **photos** | `photos/<sid>/*` | author / `moderator(D)` | append: `contributor(D)`; delete: `moderator(D)` |
| **valid time** | `effective_from(+precision)` | --- | `moderator(D)` (a correction of *when*, not *what*; triggers snapshot-fold recompute, section 4.4) |
| **fill once** (8.123 a) | a frozen `capture` field that is still empty (`method`, `device`, `software`, `captured_at`, `coordinate_system`, `markers`, `fixtures`) | author / `moderator(D)` | `moderator(D)` in place, once; a set value changes only by correction |

Two distinct acts, both explicit:

- **State change** (cut, weathered, repaired): a **new snapshot** with a later `effective_from`.
- **Correction** (wrong scan, wrong flag): `POST /snapshots/{sid}/supersede` with the corrected
  snapshot --> new document, next `version` number, **inherits the old `effective_from`**,
  `supersedes: <sid>`; the server sets `superseded_by` on the old one when the new one is
  published. A superseded snapshot drops out of resolution (section 4.1), the fold and default lists,
  stays retrievable, and shows as "corrected" on the timeline. If the old one was
  `current_snapshot_id`, the new one replaces it on publish; otherwise it never becomes current
  (`promote` is ignored). Any snapshot can be corrected: the correction keeps the place of the
  first record of its `supersedes` chain in the order (I3) and on the timeline (decision 8.123 b).
  No role edits a frozen field in place; an empty `capture` field is filled once (8.123 a).

**Creation is always `draft`.** Files (PLYs, photos) are uploaded while `draft`; then `submit`, or
for a moderator `submit` + `publish?promote=1` in one call. The 0.5 immediate-promote branch of
`create_snapshot` is removed.

#### 3.2.3 Capture (decision 7.7)

`capture` says how *this* snapshot's geometry was recorded --- and keeps everything that appears in
the capture but is **not the component** out of `geometry`:

- `coordinate_system` --- what the stored coordinates are relative to, named (e.g. the robot
  gripper's marker plane, which is what the robot needs). `null` = plain Rhino Z-up world
  coordinates of an authored or hand-oriented model. Not to be confused with the snapshot's
  derived `frame`, the canonical orientation (section 4.3).
- `markers` --- labelled reference points: `role: rig` (fixed on the capture rig, e.g. the four
  blue markers of the DDU gripper) or `role: component` (stuck on the component, e.g. green markers).
- `fixtures` --- meshes captured together with the component that are not part of it (the gripper that
  held a stone during scanning), one PLY each under `capture/<snapshot_id>/fixtures/`.

No derivation (section 4.3) ever reads markers or fixtures, and they never satisfy I1. The 0.5
convention "`meshes[0]` is the component, anything else is whatever" (descriptors read only index 0)
ends: every entry of `geometry.meshes` / `point_clouds` is the component.

### 3.3 `component_evidence`

Replaces `component_measurements` (unused binding at `main_fastapi.py:90`).

```jsonc
{
  "_id": "uuid",
  "identity_id": "uuid",                       // required, immutable
                                               // no campaign_id (decision 7.2): the dataset is the study, the record's own fields the occasion

  "method": "core_compression",                // section 2.5 discriminator
  "method_version": 1,
  "source_tier": "destructive",                // copied from method spec at write; indexable
  "standard": { "code": "EN 12504-1", "year": 2019 } | null,   // CPR: technical reference documents --- Annex V 8; assessment methods incl. used products --- Art 31(1)

  "observed_at": "2026-02-27T14:30:00Z",       // when the RESULT was produced (SOSA resultTime)
  "observed_at_precision": "exact",
  "sampled_at": "2026-02-20T11:00:00Z" | null, // when the COMPONENT was sampled (phenomenonTime)
  "sampled_at_precision": "exact" | null,

  "performed_by": [ /* section 3.3.1 */ ],          // CPR: notified body / TAB / laboratory identification --- Annex V 5--7; section 10.3
  "recorded_by_user_id": "uuid", "recorded_by_username": "...",   // server-set

  "position": {                                // section 3.3.2; may be {"kind":"none", "description": "..."}
    "kind": "point" | "region" | "face" | "none",
    "snapshot_id": "uuid" | null,              // whose stored coordinates `point` is in (authored, section 3.3.2)
    "point": [x,y,z] | null,
    "description": "north face, mid-span"
  },

  "summary": {                                 // exactly one; the fold input
                                               // CPR: one performance per essential characteristic, "levels or classes" --- Art 3(13--15), Annex V 9(b)
    "quantity": "compressive_strength",
    "value": 38.3, "range": null,              // value for measurements; range for claims; either or both
    "unit": "MPa", "unit_entered": "N/mm2",
    "kind": "measured" | "claimed",
    "uncertainty": { "type": "stddev" | "expanded" | "range" | "none", "value": 1.2, "k": 2 } | null
  },
  "derived": [                                 // zero or more; never feed the fold unless quantity differs
    { "quantity": "compressive_strength_in_situ", "value": 38.3, "unit": "MPa",
      "kind": "derived", "model": { "kind": "en_13791", "reference": "...", "note": "..." } }
  ],

  "payload": { /* Appendix A, discriminated on method */ },

  "destructive": true,                         // copied from method spec
  "attachments": [                             // decision 7.3 --- replaces attachment_count; files at evidence/<_id>/<index>.<ext> (section 3.5)
                                               // CPR: certificates / validation reports attached --- Annex V 7; documents exempt from machine-readability, Art 77(1)(d); integrity per file, Art 78(h)
    { "index": 0, "name": "Pruefbericht_2026-117.pdf", "media_type": "application/pdf", "size": 812345,
      "sha256": "...",                           // same checksum on several records = the same document (e.g. one lab report for 8 cores)
      "uploaded_by_user_id": "uuid", "uploaded_at": "...",
      "removed": { "at": "...", "by_user_id": "uuid", "reason": "..." } | null }   // tombstone: file deleted, entry kept
  ],
  "notes": "...",

  "status": "draft" | "pending" | "published" | "rejected" | "withdrawn",   // moderation lifecycle (section 3.3.3, I15)
  "status_changed_by_user_id": "uuid" | null, "status_changed_at": "..." | null,
  "verification": {                                            // epistemic state (section 3.3.3)
                                                               // CPR: `accredited` <=> notified body (Art 52 id) or accreditation (Art 3(51)); Annex V 5, 7
    "state": "unverified" | "self_attested" | "reviewed" | "accredited",
    "by": { /* actor */ } | null, "at": "..." | null, "note": "..." | null
  },

  "supersedes": "uuid" | null,                 // corrections: section 3.3.4
  "superseded_by": "uuid" | null,              // CPR: reliability + integrity, Art 78(h); versioned declarations, Annex V note (3)

  "etag": "...", "created": "...", "lastmodified": "..."
}
```

#### 3.3.1 Actor

```jsonc
{ "kind": "user" | "person" | "organization",
  "user_id": "uuid" | null,
  "name": "...", "organization": "...", "organization_ror": "https://ror.org/..." | null,
  "orcid": "..." | null, "email": "..." | null,
  "url": "https://..." | null,                          // optional http / https link (8.133); public like the organization
  "role": "operator" | "supervisor" | "laboratory" | "client" | "witness",
  "accreditation": {                                   // decision 6.8; null unless the organization is accredited
    "scheme": "iso_17025" | "notified_body",           // lab accreditation (e.g. DAkkS) | CPR notified body (Art 52 number)
    "id": "D-PL-12345-01-00" | "NB 1234",
    "body": "DAkkS" | "...",                             // accrediting / notifying authority
    "scope": ["EN 12504-1", "EN 12390-3"],             // standards covered
    "valid_until": "..." | null
  } | null,
  "redacted_at": "..." | null }                          // GDPR redaction, section 3.1.4
// CPR: no end-user personal data without consent --- Art 77(1)(e) (GDPR Art 6); Annex V 5--7 notified bodies / reports
```

`verification.state == "accredited"` requires at least one `performed_by` actor whose
`accreditation.scope` contains the evidence's `standard.code` and whose `valid_until` is null or
>= `observed_at` (I22). Lab accreditation (ISO/IEC 17025) is the normal case for a core test;
notified bodies (CPR Art 52) are for conformity assessment --- both are needed.

**Profile copy (decision 8.133 e).** When a record is written (create, PATCH, correction, web and GH
alike), an actor of kind `user` whose `name`, `organization`, `organization_ror` or `orcid` is empty
gets the value from that account's profile (section 3.7); a typed value wins, a redacted actor is
left alone. It is a copy: a later profile change never rewrites a record. The same fill applies to
the `origin.source` actor of an identity. In Grasshopper the `Actor` component's `Me` input builds the
signed-in account's actor from `GET /users/me` (id, name, organisation, ROR, ORCID, role = the `Role` input
or the profile's default role; typed inputs override, a typed `UserID` that is not the account's own adds a
warning; no e-mail), read at most once a minute per server and user.

Projections (decision 6.13): anonymous --> `organization` and `url` only; authenticated users --> + `name`,
`orcid`, `role`; `email` only for `admin` and `moderator(D)` of the record's dataset, **never** in
list responses (GDPR data minimisation).

#### 3.3.2 Position

`position.snapshot_id` is **authored** (the snapshot the operator picked the point on), unlike the
derived snapshot context. `point` is in that snapshot's stored geometry coordinates (Rhino Z-up;
for a robot scan, the coordinate system named by `capture.coordinate_system`, section 3.2.3) --- never in
the canonical `frame`. `kind: "none"` + `description` must always be sufficient.

When the snapshot is later corrected in new coordinates, the record keeps its `snapshot_id` and
point; the viewer draws it only on that snapshot. When a correction changes the geometry, the
correction dialog warns "N evidence records are positioned on the previous snapshot" and lists
them, each linked to its own correction in the evidence form, where the point is picked again
(a reinforcement layout: re-imported bars); there is no bulk re-placing tool in 0.6 (decision
8.87). A correction that keeps the geometry keeps the coordinates and warns nothing. No transform
between snapshots is stored in 0.6 (decision 8.16).

#### 3.3.3 Moderation vs. verification

The 0.5 snapshot `validated` boolean was a **publish gate** (admin-only, "pending approval",
default filter everywhere). One bit conflates three concerns, so they are split --- and the same
`status` lifecycle now applies to snapshots (section 3.2):

| field | concern | actor | effect |
|---|---|---|---|
| `status` | moderation --- is this allowed in the catalog? | admin / moderator | `published` is the only status that lists by default, is visible beyond D (section 3.6), and enters the fold |
| `verification.state` | epistemic --- has someone competent confirmed it is what it claims? | the recorder (`self_attested` only), a second person with `reviewer(D)` (`reviewed`, `accredited`; decision 8.12) | scales confidence in the fold (section 4.4) |
| freeze | immutability | system, on `status --> published` | result-bearing fields become read-only; corrections supersede (section 3.3.4) |

Lifecycle: `draft` (author and `moderator(D)` edit) --> `pending` (submitted; `moderator(D)` edits,
the author may recall it to `draft`, 8.18) --> `published` \| `rejected`;
`published` --> `withdrawn` (tombstone, section 3.1.4) and back by reinstatement; a published evidence
record also leaves the default set when superseded (section 3.3.4).
`verification` is independent of `status`: it can be set before or after publishing. Who sets
which state (decision 8.12):

- **`self_attested`** --- the recorder's own claim ("I performed this and stand by the result",
  a checkbox in the evidence form). Allowed only when `performed_by` contains an actor with
  `user_id == recorded_by_user_id`; a result from an outside lab stays `unverified` until reviewed.
  The recorder toggles `unverified` <--> `self_attested` and never overrides a reviewer's state.
- **`reviewed`, `accredited`** --- four eyes: `reviewer(D)` (decision 6.5: per-dataset membership
  role, orthogonal to `moderator`) or `admin`, who is neither the recorder nor a `performed_by`
  user. No admin exception. The server sets `verification.by` (the reviewer as a `user` actor) and
  `at` (I27). A one-person dataset cannot reach `reviewed` without a second person.
- **`accredited`** additionally needs I22 (the typed-in `accreditation` block covers the standard)
  and a `verification.note` saying what the reviewer checked; the reviewer view shows the block
  and links the accreditation body's public register (e.g. DAkkS). No curated organisation
  registry in 0.6.
- Changing a result field (the frozen set of section 3.3.4) while `draft` / `pending` resets
  `reviewed` / `accredited` to `unverified` --- a review never outlives what it reviewed.

Verification factors are policy constants:

| `verification.state` | factor |
|---|---|
| `unverified` | 0.70 |
| `self_attested` | 0.85 |
| `reviewed` | 1.00 |
| `accredited` | 1.00 (the responsible organization holds accreditation for the method; recorded on the actor) |

Snapshots use the same `status` enum and transitions (I15) but have no `verification`.

#### 3.3.4 Corrections --- supersede, don't edit

Once `status == "published"`, these fields are frozen: `payload`, `summary`, `derived`,
`observed_at*`, `sampled_at*`, `performed_by`, `standard`, `method*`, `position.snapshot_id`,
`position.point`. A correction is a **new record** with `supersedes: <old_id>`; the server sets
`superseded_by` on the old one, which drops out of default listings and the fold but stays
retrievable by id and appears in the timeline as "superseded". Still editable in place after
publish: `notes`, `position.description`, `verification`. **Attachments are add-only after
publish** (decision 7.3): `contributor(D)` adds; only `moderator(D)` removes, with a reason, and
the `attachments[]` entry stays as a tombstone (`removed`) while the file is deleted --- the same
rule as snapshot photos (section 3.2.2).

Every list query defaults to `superseded_by: null`; `?include=superseded` lifts it.

### 3.4 `designs` --- removed (decision 7.11)

CSC records components, not designs. Evaluating a design built from catalog components happens in GH
on fetched passports; published, editable designs belong in tools built for that (e.g. Speckle).
The `designs` collection, its routes, the web `/designs` pages and the GH design components go.

### 3.5 On-disk companions

```
meshes/<snapshot_id>/<i>/{reduced,detailed}.ply     unchanged
point_clouds/<snapshot_id>/<i>.ply                  unchanged
previews/<snapshot_id>.webp                         unchanged
photos/<snapshot_id>/<index>.jpg                    unchanged
proxies/<snapshot_id>/<i>/<face_id>.png             NEW  16-bit PNG, one per face, channels per section 3.2.1
capture/<snapshot_id>/fixtures/<i>.ply              NEW  fixture meshes (e.g. robot gripper), never read by derivations (section 3.2.3)
evidence/<evidence_id>/<index>.<ext>                NEW  pdf | jpg | png | webp; sniffed, not trusted  (CPR: Annex V 7 reports; retention Art 75(2)(i))
```

Detail levels (decision 8.23): the inline `geometry.meshes` / `point_clouds` are the **preview**,
`reduced.ply` the **reduced** mesh, `detailed.ply` and the point-cloud PLY the **original** (as
uploaded). The file name `detailed` stays until a later rename; schema values and the interface say
`original`.

Evidence attachments (decision 7.3): one upload attached to several records is stored once **per
record** --- hard links where the filesystem allows, else copies --- so every record owns its files
and no reference counting exists. PDFs are stored byte-for-byte; images go through the snapshot
photo pipeline (`snapshot_images.py`). `sha256` in `attachments[]` is computed over the stored
bytes.

**Photo metadata (decision 7.13)** --- for snapshot photos and evidence images alike, the upload
pipeline removes the EXIF GPS block, owner / artist and body serial number, and keeps orientation,
capture time (`DateTimeOriginal`) and camera make / model. Where a component is stays the snapshot's
chosen `location`, never the photo's GPS.

New env vars: `SNAPSHOT_PROXIES_DIR` (the `proxies/` folder above) and `SNAPSHOT_CAPTURE_DIR`
(the `capture/` folder), both required since P5; `EVIDENCE_ATTACHMENTS_DIR` (+ upload limit)
follows with P6, added to `_REQUIRED_ENV`.

---

### 3.6 `datasets` (NEW collection --- decision 6.5)

A dataset is a **project**: the unit of membership, permission and visibility. Every identity
belongs to exactly one.

```jsonc
{
  "_id": "beyond_debris",                    // slug, immutable; = identity.dataset (FK)
  "name": "Beyond Debris",
  "description": "...",                     // set by step 11b from the mapping (8.25)
  "visibility": "members" | "catalog",       // DEFAULT "members" (user decision)
  "reviewed": true | false,                  // 8.139: an admin has looked at a user-created dataset; false hides it from the catalog
  "created_by_user_id": "uuid" | null,       // the creating account (a user-created dataset), else null
  "members": [
    { "user_id": "uuid", "roles": ["contributor", "reviewer", "moderator"],   // a set, not a ladder
      "added_by_user_id": "uuid", "added_at": "..." }
  ],
  "created": "...", "lastmodified": "..."
}
```

Index: `members.user_id`. `identity.dataset` stops being a merge-vocab string (section 2 extension
policy: the merge pattern is removed; `datasets` and `materials` are collections).

**User-created datasets (decision 8.139).** Any signed-in account with a verified e-mail address (not
disabled) may create a dataset with `POST /datasets` (name; the `_id` slug is derived from the name,
made unique with a numeric suffix, and immutable). The creator becomes `moderator` and `contributor` of
it; the dataset starts `visibility: members` and `reviewed: false`. A dataset that is not reviewed
cannot be `catalog`, and no component of it can be made public (the metadata PATCH, the create with
`is_public`, `POST /datasets/{did}/public`; the dry run still answers) until an admin sets
`reviewed: true` with `PATCH /datasets/{did}` (the only admin-only field; 409 otherwise). The reviewed
flag is not a member right: admins pass the gate. Datasets created by an admin, and every dataset that
existed before 0.6.1.0, are `reviewed: true` (the field defaults to true; startup sets it once on
documents without it). A non-admin may create `CSC_MAX_DATASETS_PER_USER` datasets (env, default 3,
counted by `created_by_user_id`; admins are not limited; 403 beyond). The last `moderator` of a dataset
cannot be removed or demoted with `PUT /datasets/{did}/members/{user_id}` (409; an admin may). A
dataset is deleted with `DELETE /datasets/{did}` by `moderator(D)` or an admin, **only while it holds
no identity** (409 with the count otherwise, for admins too: move the components first, section 7.0);
open invitations to it are revoked. Creating a dataset mails the admins ("Dataset created"); a mail
failure never blocks the create.

**Visibility of published components** --- three tiers:

| viewer | sees a published component of dataset D when ... |
|---|---|
| anonymous | the component is `is_public` ("completely public") |
| logged in, not a member of D | D is `catalog`, **or** the component is `is_public` |
| member of D | always --- all of D, plus the row above for every other dataset |
| admin | always |

An anonymous caller never receives a person: responses on the public tier carry no username, name, e-mail or user id (authors, recorders, reviewers, moderators, reservations, history actors) --- decision 8.101. Every identity-shaped response carries the response-only boolean `is_reserved` (the stored `reserved` holds the user id and reaches signed-in callers only); ETags of viewer-dependent responses are viewer-specific; public-tier responses send `Vary: Authorization`.

As one predicate: `admin or member(D) or (logged_in and D.visibility == catalog) or is_public`.
Unpublished records: section 7.0.

**The public flag in the web (decision 8.131).** `is_public` is set per component with the ordinary
metadata PATCH (`moderator(D)`, or the creator while unpublished, 8.9; the "Public" switch in "Edit
details") and for a whole dataset with `POST /datasets/{did}/public` (`moderator(D)`): it sets the
flag on the dataset's components that were ever published (3.1.5) and are not withdrawn, where it
differs, and logs each change like a metadata PATCH. No component follows another: children never
inherit the flag (6.2).

### 3.7 `users` changes

Global `role in {user, admin}` unchanged. `username` is stored lowercase and unique; sign-in by username or e-mail ignores case (decision 8.28, I29). `admin` = system role and **implicit full membership of
every dataset** --- kept as the testing and emergency hatch (user decision); at least one enabled
admin must exist (I20). No `moderated_datasets` field (0.5.0.2 plan superseded by memberships).
The shared `ddu` account stays as the internal **user-role test account** (decision 8.22); all
its records move to personal accounts by the 8.24 mapping (section 8 step 11b), so a test session
never acts as the author of real records. The `admin` account likewise stays as the system admin
and the **admin-role test account**; personal admin accounts are additional (decision 8.25). Admins see every
dataset, so production has exactly two admin accounts, both held by the maintainer (decision 8.125 b). Snapshot
files are served only through the checked `/snapshots/...` routes, never from the web server's document root
(8.125 a).

**Profile (decision 8.133).** An account carries `full_name` (editable), `organization` (free text,
max 200), `organization_ror` (optional; any of `https://ror.org/<id>`, `ror.org/<id>` or the bare id is
format-checked and stored as `https://ror.org/<id>`), `orcid` (optional; format and ISO 7064 MOD 11-2
checksum checked; a URL or an id without hyphens is accepted, stored as `0000-0002-1825-0097`) and
`default_role` (an actor role, default `operator`). `GET /users/me` returns them with the roles per
dataset; `PATCH /users/me` changes `full_name`, `organization`, `organization_ror`, `orcid` and
`default_role` (a blank value clears; a bad value is 422 with the field named). The profile is not
shown anywhere on its own: it appears through the records it fills (section 3.3.1). `POST
/actors/redact` blanks `full_name`, `organization`, `organization_ror` and `orcid` of the account as
well (the account and its `default_role` stay).

**Registration (decision 8.14).** Self-registration is open to addresses of
`CSC_OPEN_REGISTRATION_DOMAINS` (env, comma-separated, subdomains included; empty by default, which
means invite only, 8.172), with the verification email as in 0.5. Every other address needs an **invitation**:

```jsonc
// invitations
{ "_id": "uuid",
  "email": "...",                            // required --- invitations are bound to one address
  "code_sha256": "...",                      // the code (16-char base32, 80 bit) is mailed once, never stored
  "dataset": "slug" | null, "roles": ["contributor", ...],   // granted on redemption
  "created_by_user_id": "uuid", "created": "...",
  "expires_at": "...",                       // default created + 14 days
  "used_at": "..." | null, "used_by_user_id": "uuid" | null,
  "revoked_at": "..." | null }
```

`admin` invites anyone into any dataset; `moderator(D)` invites only into D with D's roles. The
mail carries `/auth/register?code=...`; registering with a code requires the invited address,
which then counts as verified. A code is single-use; a batch is a list of addresses, one
invitation each. There are no open codes. Index: `code_sha256` (unique), `email`.
An invitation also carries `revoked_by_user_id`; the account made from it carries
`invitation_id` (the admin list's "invited" filter, 8.21). `POST /invitations` reports an
address that already has an account as `exists` instead of inviting it (add it with the member
editor). A code is compared case-insensitively.

**Adding people to a dataset (decision 8.20).** The member editor takes an **email address** and
the roles. An existing account is added at once and notified by mail ("added to dataset X as
contributor by Y"); an address without an account gets an invitation --- for **any** domain, so an
open-domain registrant (a TU student) arrives with the dataset roles already assigned. Lookup:
`moderator(D)` must type the exact address (no user search, no user list --- moderators cannot
browse who is registered); `admin` gets a search (username, name, email; prefix match) in the same
editor, plus the full user list in `/admin`.

**Admin user list (decision 8.21).** `/admin/users` shows each account with its memberships
(dataset + roles, joined from `datasets.members`) and filters, combinable and kept in the URL so
a filtered view can be bookmarked: text (username, name, email), **dataset** (member of),
**dataset role** (in that dataset, or in any), **no dataset** (unaffiliated accounts), **global
role** (`user` / `admin`), **account state** (enabled, disabled, email unverified), **invited**
(registered through an invitation --- from `invitations.used_by_user_id`). Open invitations are
listed in a second tab with the same dataset filter and their state (open, used, expired,
revoked). No bulk actions in 0.6.

**Mail (decision 8.124).** Four mails, one template (plain text + HTML, every inserted value escaped, English,
subject prefix `[CSC]`, a footer saying why the address got it and linking `/imprint`): verification, password
reset, invitation, "added to dataset". `From` is one monitored mailbox of the production SMTP (Uberspace);
`Reply-To` is the acting moderator for the invitation and the member notice, none otherwise. Mails are sent off
the event loop. A failed invitation or member notice is reported to the inviter (`mail_failed`, **Resend** issues a
new code); the registration link is never shown to anyone but the mailbox. **Password reset:** `POST
/auth/password-reset` always 202, a single-use token (hash stored, 1 h, rate-limited per address and IP),
`POST /auth/password-reset/confirm`; the user's `password_changed_at` (also set by `change-password`) refuses every
token issued before it.

### 3.8 `change_log` (NEW collection --- decision 8.36)

Append-only history of every authored or server-maintained field change on identities,
snapshots and evidence (EN 18221 archiving; DIN SPEC 91484 traceability). Status changes keep
their own `status_history` (8.30); derived fields (`properties`, `frame`, proxies, descriptors,
`shape_class` unless assigned) are never logged.

```jsonc
{
  "_id": "uuid",
  "record_kind": "identity" | "snapshot" | "evidence",
  "record_id": "uuid",
  "identity_id": "uuid",                       // for timeline queries
  "at": "...",
  "by_user_id": "uuid" | null,                 // null for server and migration writes
  "cause": "patch" | "inherited_from_parent" | "material_merge" | "exit" | "reenter"
         | "withdraw" | "reinstate" | "migration",
  "source_record_id": "uuid" | null,           // the parent (inherited_from_parent), the merged material, ...
  "changes": [ { "path": "origin.at", "old": "...", "new": "..." } ]
}
```

- Written in the same request as the change; a write that changes nothing writes no entry.
- **Point in time:** `GET /identities/{id}?as_of=<date>` (and the same on snapshots and evidence)
  = the current document with every later entry rolled back. Rolled-back derived fields are
  omitted, not recomputed.
- **Access:** members of D and `admin` read the entries (`GET /identities/{id}/changes`); the
  timeline outside D shows "metadata changed (date)" only --- old values may name people.
- **Redaction** (`POST /actors/redact`, section 3.1.4) also blanks the person's `name`, `email`,
  `orcid` inside `old` / `new` values.
- **Purge** (section 3.1.4) deletes the record's entries with the record.
- The migration writes no entries: history starts at cutover (`cause: migration` is for later
  data-repair scripts). `reserved` is not logged --- a booking, not a fact about the component;
  `current_snapshot_id` is (promote / fallback, cause `patch`).
- Indexes: `(record_id, at)`, `(identity_id, at)`.

## 4. Derivations

All are pure functions in `apps/catalog/`, unit-tested without a database, invoked from routes
and from crons. Each has a `*_VERSION` constant stored alongside its output so a rule change can
be detected and recomputed (`--recompute`).

### 4.1 Snapshot timeline --- `timeline.py`

`effective_from` is **valid time**: when the physical state this snapshot describes began.
(CPR: the DPP must be kept "accurate, complete, and up-to-date" with arrangements for updating an
existing product's passport, Art 76(1), 75(2)(e) --- the snapshot chain *is* that arrangement.)

- Set when the snapshot is created: now, or the author's value for a state that began earlier
  (the snapshot form, section 7.6). A correction inherits its predecessor's (section 3.2.2).
- **Default for v0 (decision 8.10):** `origin.at` with its precision when known --- the component is
  assumed unchanged since it left its previous context; else `capture.captured_at`; else `created`.
  A child's v0 (cut from a parent) starts at the cut: `created` or the author's date --- never the
  parent's inherited `origin.at`. Later snapshots: now or the author's date; the first snapshot
  after a **re-entry** defaults to the new `origin.at` (8.19). The v0 of an **in-place** component (`origin.planned`, section 3.1.6) starts at its survey date (the author's date, else `capture.captured_at`, else `created`), never at the planned `origin.at` (8.104).
- **Evidence outside the snapshot history** (8.10): resolution `before_first` (e.g. an inspection
  while the component was still installed) or `after_exit` (e.g. inspected in the building it went
  into) feeds no snapshot's `properties` --- no snapshot records that state. The record belongs to
  the identity like all evidence (I5): identity-scoped quantities fold from it as from any
  evidence, and every record --- of either scope --- is listed on the identity page and the timeline
  under "before cataloguing" / "after leaving circulation". **Archived cycles count too (8.19):**
  a date between a `past_cycles[k].exit.at` and the next cycle's `origin.at` (the time the component
  was installed elsewhere, returned or lost before it re-entered) also resolves to `after_exit`.
- After publish, `moderator(D)`-editable via `PATCH /snapshots/{sid}` (section 7.1) --- decision 6.6.
- Always set: there are no virtual snapshots (decision 7.12).
- Monotonic in `version` per identity over non-superseded, non-withdrawn snapshots (I3); a
  correction shares its predecessor's value. Violations are rejected.

```
resolve_snapshot_at(snapshots, at) -> Context
  candidates = [s for s in snapshots if s.status == "published"
                and s.superseded_by is None and s.effective_from <= at]
  if none:            Context(snapshot_id=None, resolution="before_first")
  else:               s = max(candidates, key=(effective_from, version))
                      resolution = "exact" | "approximate" (if effective_from_precision coarser than `at` gap)
  if identity.exit and at > identity.exit.at:     resolution="after_exit"
  for (cycle, next_origin) in gaps(identity.past_cycles, identity.origin):      # 8.19
      if cycle.exit.at < at < next_origin.at:     resolution="after_exit"
```

**Never persisted** on the evidence document. Returned under `context` when
`?include=context`. For `core_compression`, `at = sampled_at`; for all other methods
`at = observed_at`. (Rule: method spec declares `context_time: "sampled_at" | "observed_at"`.)

### 4.2 Shape class --- `shape_class.py`

Inputs: the frame's box extents (`bbx`, section 4.3 stage 1) sorted `e1 >= e2 >= e3` and
`descriptors.{boxscore, spherescore, linescore, planescore}` --- computed in stage 1 from the same hull and box as the frame (decision 8.7), so always present. Sorting makes the
class independent of the frame's axis order. Stage 1 does not read the class: the column rule
uses the box's elongation (decision 8.52), so frame and class never wait on each other.

```
linear_ok = e1/e2 >= T_LINEAR
planar_ok = e2/e3 >= T_PLANAR
if linear_ok and planar_ok:                 linear if e1/e2 >= e2/e3 else planar   # the stronger elongation wins (8.58)
elif linear_ok:                             linear          # elongation first (decision 8.56)
elif planar_ok:                             planar
elif boxscore > T_IRREGULAR:                irregular       # hull << OBB: pocketed, blobby
else:                                       block
```

Elongation is tested before the hull score (decision 8.56): a clearly elongated or flat component
is linear or planar even when its hull is uneven (zirkus timber, aggregations); only the
remaining compact components can be irregular. A component that passes both tests takes the class of
its stronger elongation (decision 8.58): a long thin strip (e1/e2 3.3, e2/e3 25) is planar, a
batten or board (e1/e2 20, e2/e3 5) linear.

**Thresholds, frozen 2026-10-02 on dump 261001 (decision 8.59):** `T_LINEAR = 3`,
`T_PLANAR = 3`, `T_IRREGULAR = 25`. The tuning script and its tables
(`scripts/dev/tune_geometry.py`) stay part of the deliverable; a change of thresholds is a
version bump of the stage. `composite` is never produced. Stored with `shape_class_source: "derived"`; a user
override writes `"assigned"` and is not overwritten by recompute. Setting the override to
`null` returns it to derived: the source becomes `"derived"` and the stage recomputes
(decision 8.55; same rule for `complexity`, and as for `material_class`, I25).

### 4.2b Complexity --- `complexity.py` (decision 6.15)

Ordinal 0--3 (0 simple, 1 normal, 2 complex, 3 very complex). Inputs: primary-proxy residual
`p95_mm / e1` (how far the component departs from its proxy), `boxscore` (hull concavity), and
`shape_class == composite` => >= 2. Thresholds tuned by the same script as section 4.2 against the
**71 `beyond_debris` (0.5: `sas_cita_scans`) ratings, which are authored per component** (user) --- the only genuine labels;
confusion table part of the deliverable. **Frozen 2026-10-02 (decision 8.59):** residual
`p95_mm / e1` thresholds `0.005 / 0.05 / 0.12`, `boxscore` thresholds `5 / 15 / 45` (on 261001:
44 of 71 authored ratings exact, 71 of 71 within one level). `complexity_source: derived |
assigned`; assigned is never overwritten.

### 4.3 Proxy fitting --- `proxies/registry.py` + `proxies/specs.py`

Mirrors `descriptors/registry.py`. One `ProxySpec` per primitive:

```
ProxySpec(name, params_model, fit, faces, uv_map, deviation, applicable_shape_classes)
```

Default primary proxy by `shape_class` (section 6).

**Derivation is server-side only (decision 6.14).** Clients upload the source geometry they have ---
meshes, point clouds, or an authored primitive (e.g. a GH extrusion --> authored prism proxy) --- and
nothing derived. `/utility/compute-snapshot-orientation` and client-sent `bbx` / `bbx_origin` /
`pca_frame` / `frame` / `iframe` / `descriptors` are removed; the GH bridge stops computing frames.

**One runner, ordered stages** --- `main_geometry.py --stages frame,shape_class,proxies,descriptors,complexity,previews
[--recompute] [--limit] [--dry-run] [--snapshot <sid>]`, replacing `main_descriptors_simple.py` and
`main_previewgen.py` as separate crons. Order is fixed because each stage reads the previous one:

| # | stage | reads | writes | cost | when |
|---|---|---|---|---|---|
| 1 | `frame` | source geometry, identity `original_function` (decision 8.52) | `frame`, `bbx` (no proxy --- decision 7.10); the four hull scores `boxscore`, `spherescore`, `linescore`, `planescore` from the same hull + box (8.7) | cheap | **synchronous** on every source-geometry write to a draft (create, supersede, PLY upload / replace / delete, geometry PATCH) and on submit; again when `original_function` changes |
| 2 | `shape_class` | stage 1 extents + scores | `shape_class` (unless `assigned`) | cheap | synchronous, right after 1 |
| 3 | `proxies` | source + `shape_class` | fitted primary/part proxies, residuals, `deviation_maps` | expensive | async runner |
| 4 | `descriptors` | source + `frame` (radial section, rest alignment) | the expensive descriptors: radial signatures, HKS (8.6) | expensive | async runner |
| 5 | `complexity` | proxy residuals (`p95_mm` / size), `boxscore`, part count | `complexity` 0--3 (unless `assigned`) | cheap | async, after 3--4 |
| 6 | `previews` | source / proxies | `previews/<sid>.webp` | medium | async runner |

Each stage is idempotent and stores, next to its output, its `*_VERSION` **and a fingerprint of
its inputs** (decision 8.7) as the **stage stamp** `derivation.<stage> = {version, input, at,
error}` (decision 8.46) --- e.g. for `proxies`: the source geometry, `shape_class`,
`shape_class_source` and the frame. The source part is the digest of the inline geometry and, per
chosen PLY file, its path, size and modification time (decision 8.47). A stage is stale when its
stamp is missing or either differs; the cron sweeps everything stale (`main_geometry.py`; the same
stages also run off the server through the API, decisions 8.45 and 8.51). So
any change of an upstream result --- a recompute, a moderator override of `shape_class`, an
`original_function` change that flips the column rule --- makes stages 3--5 of that snapshot
stale and they rerun; no stage order can loop. Authored proxies are never refitted but still feed stage 1--2 (frame
from the authored primitive).

**The frame (stage 1, decision 7.10)** is the component's standard orientation and size, used by GH
(`ApplyFrame`, filters, arrangement), the web filters and columns, the component map, the
descriptors and the shape class. It is **not a proxy**:

1. Minimum-volume oriented bounding box of all component geometry (meshes, clouds, authored
   primitives' surfaces; never `capture` markers / fixtures) --- `trimesh.bounds.oriented_bounds`.
   Edge-aligned for box-like components; vertex PCA is not used (it lands on diagonals when two
   extents are similar or vertex density is uneven).
2. Axes by extent: **longest --> x, middle --> y, shortest --> z** (lying on its largest face);
   **`original_function == IfcColumn` and longest >= 2 x middle extent: longest --> z, middle -->
   x, shortest --> y** (standing; decision 8.52 --- elongation from this stage's own box, not the
   shape class, so a misclassified column still stands and a short column fragment lies). Same
   axis order as the add-component wizard's `canonicalizeBoxAxesMm`.
3. **Signs and ties (decision 8.15): the valid frame closest to the stored coordinates.**
   Candidates are the OBB axes assigned by step 2, where extents within
   `max(2 % of the larger, 3 mm)` of each other count as tied and may swap, with either sign per
   axis, right-handed only. The candidate with the smallest rotation from the stored axes
   (maximum `trace(R)`) wins; exact ties go by a fixed candidate order. For round sections the
   OBB's angle about the long axis is taken as trimesh returns it (deterministic on the same
   input). Re-runs give the same frame; signs are not intrinsic (a rescan in another pose may
   differ by a 180 degree flip). `frame.o` = box centre; `bbx` = extents along x / y / z.
4. **Never upside down against the input (decision 8.53).** Before step 3's `trace(R)`: when the
   canonical z of a candidate lies within 60 degrees of the stored z axis (|z . Z| >= 0.5), only
   candidates with `z . Z > 0` are valid --- the component keeps the input's up direction. Step 3
   then decides among the rest. The frame report (rehearsal, tuning tables) lists every snapshot
   whose canonical z points against stored z (`z . Z < 0`) and every axis-order change against
   0.5, for review.

Recomputed when `original_function` changes (no longer on a `shape_class` change, 8.52).

**The frame is a transform, never a re-orientation** (user; the reason 0.5 introduced
`pca_frame`). Stored geometry keeps the coordinates it was uploaded in, whatever produced them ---
the DDU rubble scans stay in the robot gripper's marker plane (`capture.coordinate_system`),
which the robot workflow needs. `frame` maps those stored coordinates to the canonical
orientation, so the canonical orientation is always retrievable (GH `ApplyFrame`, the viewer's
"canonical" view) and the upload orientation is never lost or overwritten. Nothing forces an
orientation on upload.
"As installed" orientation (beam depth vertical, top face up) is not derivable from geometry --- a
later assigned override (additive).

Proxy fitting per snapshot (stage 3):

1. Load highest-resolution source (`detailed.ply` > `reduced.ply` > inline mesh > cloud PLY >
   inline cloud), same priority as descriptors --- over **all** component meshes (else all
   clouds, else the authored proxies; a mesh and a cloud of one scan are one state, decision
   8.47), never `capture` markers or fixtures (section 3.2.3). Residuals, deviation maps and the
   HKS sample use a seeded surface sample of this source (decisions 8.48, 8.6).
2. Fit per spec --- **no new dependency** (decision 6.11; numpy, scipy, trimesh, shapely only):
   - `box`: `obb` = the frame's box (stage 1), optional `lsq` refine.
   - `prism`, planar shape class: the frame's shortest axis = thickness direction; project
     points; outline via `shapely.concave_hull` (already used by the radial signature) x thickness.
   - `prism`, linear shape class: `trimesh` section at mid-span across the frame's longest axis -->
     profile polygon (shapely) x length.
   - `cylinder`: the frame's longest axis; algebraic circle fit (Kasa/Taubin) on the projected section
     inside an **in-house RANSAC loop** (`proxies/robust.py`, ~50 lines numpy, seeded RNG for
     reproducibility) --> `fit.method: ransac`, `inlier_ratio`.
   - `hull`: `trimesh` convex hull, deterministic.
   Rejected: Open3D (heavy wheel + system GL libs on shared hosting, two functions used),
   `pyransac3d` (unmaintained).
3. Residuals: signed distance of the surface sample (seeded; about 3 points per deviation-map cell of the
   sampled area, at least 50 000, at most 300 000, decision 8.119) to the proxy surface
   --> `rms/p95/max`, `inlier_ratio` at a tolerance from the spec (3 mm; decision 8.48).
4. Deviation maps: transform points into the proxy's placement; assign each point to the face whose
   outward normal best matches the point's surface normal (nearest face plane only when no face
   matches with `|n . face| >= 0.5`, e.g. at edges; decision 8.119), so a recessed surface stays on the
   face it looks toward; the map's distance is the signed distance to that face's plane or surface (8.121;
   residuals stay the distance to the nearest proxy surface); for each face, orthographic projection onto the face plane, regular grid at `resolution_mm`; per cell aggregate mean signed
   distance, mean angle between point normal and face normal, and occupancy count --> three 16-bit
   channels of one RGB PNG (layout and units: decision 8.49). Cylinder lateral face unrolls to (theta, z). Hull faces are triangles, one map each is
   too many --- **hull uses a single spherical (theta, phi) map** of concavity depth instead.
5. Write `fit` and `deviation_maps`. The frame (`frame`, `bbx`) is stage 1's and is never
   rewritten from a proxy.

Authored proxies (`fit.method == "authored"`) are skipped by the cron.

**HKS descriptor (stage 4, decision 8.6).** The heat kernel signature is computed on **3000 points
spread evenly over the component's surface** with `robust_laplacian.point_cloud_laplacian`, never
on the mesh topology and never on the convex hull:

1. Sample: meshes and authored primitives area-uniformly; point clouds thinned to the same size;
   fixed seed; all component geometry, never `capture` markers / fixtures (I23).
2. 64 non-zero eigenpairs of `L phi = lambda M phi`; time grid **fixed in area-normalised units**
   (one grid for the catalogue, not per shape), so values compare across components.
3. Per-point HKS, mass-weighted mean + variance pooling, L2-normalised (as in `hks_features.py`).

Intrinsic, so it needs no frame (8.1). Why points: in the 260916 probe every mesh failure came from
a mesh in disconnected pieces (scan islands; unmerged seams) --- the sample never failed (169 / 169)
and ranks components like the intact mesh (rho 0.98); the hull always works but describes the envelope
only (rho 0.34). Errors raise and are recorded by the runner; `HKS_VERSION` versions the result.

### 4.4 Property fold --- `properties.py`

One pure function, two call sites that differ only in the input filter and the target:

| target | input set | runs on |
|---|---|---|
| `identity.properties` | all published, non-superseded evidence for the identity; quantities with `scope == identity` | evidence publish / withdraw / reinstate / supersede / verification change; identity creation with parents (inheritance); **a parent's `properties` changing** (recomputes every descendant that still inherits --- same propagation as section 3.1.2) |
| `snapshot.properties` (per snapshot) | the **as-of** set: published, non-superseded evidence whose resolved context (section 4.1) is *this* snapshot --- `before_first` / `after_exit` evidence enters no snapshot (8.10); quantities with `scope == snapshot` | the same evidence events, **plus** any `effective_from` change on any snapshot of the identity (it moves the windows), plus snapshot publish / withdraw / reinstate / supersede |

Both targets also recompute on an **exit, an undone exit, a re-entry and an origin change** of the
identity: they move the context windows of section 4.1 (`after_exit`, archived cycles; 8.10,
8.19; decision 8.70).

Unpublished evidence (draft, pending, rejected) never enters the fold, so creating, rejecting or
hard-deleting it triggers nothing.

Both also under a `--recompute` cron. Inheritance (parents) applies to the identity target only.

```
fold(quantities, evidence, parents_of=None) -> properties
  E = evidence with status == "published" and superseded_by == null      # caller pre-filters by as-of
  R = [(e, r) for e in E for r in [e.summary, *e.derived]]               # every result a record carries (I7: one per quantity per record)
  for quantity q in quantities:                                           # caller passes the target's scope
    Rq = [(e, r) for (e, r) in R if r.quantity == q]
    if Rq:
      top = first tier in ranking[q] with any e.source_tier == tier for (e, r) in Rq   # highest tier wins outright
      Rt = [(e, r) in Rq if e.source_tier == top]
      lo = min(r.range[0] if r.range else r.value - u(r)), hi = max(r.range[1] if r.range else r.value + u(r))
      n = len(Rt)                                                         # records, one result each
      v = mean(VERIFICATION_FACTOR[e.verification.state] for (e, r) in Rt)   # section 3.3.3
      confidence = min(0.99, (1 - (1 - base[top]) * n ** -ALPHA) * v)   # ALPHA = 0.5
      properties[q] = {range:[lo,hi], unit, confidence, source: top, n, evidence_ids, inherited_from: null}
    elif parents_of and (parents := parents_of()):                        # identity target only
      P = [p for p in parents if p.properties[q]]
      if P:                                                               # merge (>1): union, weakest confidence (6.13)
        properties[q] = {range: union(p.properties[q].range for p in P), unit,
                         confidence: min(p.properties[q].confidence for p in P) * INHERIT_K,
                         source: "inherited", inherited_from: [p._id for p in P], n: 0}
```

`u(r)` = the result's expanded uncertainty if present, else 0 (`derived[]` entries carry none).
A `derived[]` result enters with its record's `source_tier` --- a strength estimated from a rebound
set (ndt) is outranked by one converted from a core (destructive). Categorical quantities: `range`
is the set of distinct values in the top tier; confidence as above. Ordinal: min..max.

Lower-tier evidence is not folded but is returned by `GET /identities/{id}/properties` under
`outranked_evidence_ids` so the UI can show "archival claim outranked by core test" --- distinct from
*superseded* (a correction, section 3.3.4).

### 4.5 Evidence method registry --- `evidence/registry.py` + `evidence/specs.py`

```
EvidenceMethodSpec(
  name, payload_model, source_tier, destructive, default_standard,
  summary_quantity, summary_unit, context_time,
  derive_summary(payload) -> summary,           # median; F/A
  validate(payload, standard) -> list[str],     # n>=9; F/A tolerance; l/d class
)
```

`ALL_EVIDENCE_SPECS` drives the discriminated union, JSON Schema endpoints, `GET
/evidence/methods`, and the frontend form registry. **Adding a method = adding one spec.**

`source_tier` is a constant for every method except `reinforcement_layout`, where it is a function
of the payload (`basis`: `drawing` --> `archival`, `scan` --> `ndt`, `exposed` --> `visual`; decision
7.8). The record's `source_tier` is still copied at write time and indexable.

---

## 5. Invariants (backend must reject)

IDs are stable (referenced throughout); I12 is kept as a tombstone.

| # | Rule |
|---|---|
| I1 | Snapshot geometry has >=1 of `meshes`, `point_clouds`, or a proxy with `fit.method == "authored"`. |
| I2 | Exactly one proxy with `role == "primary"` per snapshot once proxies exist. |
| I3 | `effective_from` is always set; over non-superseded, non-withdrawn snapshots it is monotonic in `version` per identity (a superseding snapshot shares its predecessor's `effective_from` and is ordered by the `version` of the first record of its `supersedes` chain, 8.123 b). |
| I3b | At most one snapshot with `status in {draft, pending}` per identity. `current_snapshot_id`, if not null, references a `published` snapshot; it is null only when the identity has no published, non-superseded snapshot left (8.17). |
| I4 | `shape_class == "composite"` => `shape_class_source == "assigned"`. |
| I5 | Evidence `identity_id` is immutable after create. |
| I6 | `summary` has `value` or `range` (or both), matching the quantity's kind and canonical unit after conversion. The one exception: an `archival_document` may carry no `summary` at all --- a **document**, which never enters the fold (8.106); every other method requires one. |
| I7 | Within one record, `summary.quantity` and every `derived[].quantity` are pairwise distinct --- a derived value never shadows the measured one, and each quantity has at most one result per record (the fold counts records, section 4.4). |
| I8 | `payload` validates against the method's model with `extra = "forbid"`, plus `spec.validate()` returns no errors. |
| I9 | `position.snapshot_id`, if set, belongs to the same `identity_id`. |
| I10 | `observed_at >= sampled_at` when both present. |
| I11 | `properties` is never accepted from a client; any write path recomputes it. |
| I12 | *dropped (6.13)* --- function and shape are orthogonal (4.1). |
| I13 | Frozen fields (section 3.3.4) of a `published` evidence record cannot be changed by PATCH; the only path is a superseding record. |
| I14 | `supersedes` must reference a `published` record of the same `identity_id` and same `method`; a record can be superseded at most once (no forks), and at most one `draft` / `pending` record may name it in `supersedes` at a time (8.16). |
| I15 | `status` transitions (snapshots and evidence): `draft-->pending`, `pending-->draft` (author recall, 8.18), `pending-->published\|rejected`, `rejected-->draft` (resubmit), `published-->withdrawn` (`moderator(D)`, reason required), `withdrawn-->published` (`moderator(D)` reinstate). Hard delete only from `draft\|pending\|rejected`. Evidence additionally leaves the default set via supersession. |
| I16 | `origin.construction_work`, `position_in_work`, `connection_types`, `detachability` non-empty => `origin.kind in {deinstallation, demolition}` (8.38). |
| I17 | `inherited_fields` and `inherited_from` are server-maintained: never accepted from a client except `inherited_fields` additions (re-inherit). `inherited_fields != []` => `inherited_from in parent_identities`. |
| I18 | A server-set `exit` (`recorded_by_user_id == null`, kind `split` / `merged`) exists iff the identity has >= 1 non-withdrawn child that has ever been published (a `published` or `withdrawn` snapshot); `exit.at` = the earliest such child's first `effective_from` (8.8). **For a batch** (current snapshot `quantity > 1`, section 3.1.6) the server-set `split` exists iff `remaining == 0`, with `exit.at` = the latest draw's `effective_from` (8.105). `exit.construction_work` non-null => `exit.kind == installed`. `exit.kind in {split, merged, recycled, disposed}` => `reenter` rejected. `reserved` non-empty => `exit == null`. `past_cycles` never client-writable. |
| I19 | Identity hard `DELETE` only if no snapshot or evidence of it ever reached `published` (server checks `status` history: any `published`/`withdrawn` record => 409). `?purge=1` overrides, admin only, leaves a purge stub. `withdrawn.duplicate_of` must reference a non-withdrawn identity != self (no chains: re-point to the terminal). |
| I20 | `identity.dataset` references an existing `datasets._id`. At least one enabled user with `role == admin` exists (the last admin cannot be demoted or disabled). A dataset always has >=1 `moderator` member or is administered by admins only (allowed, warned). |
| I21 | Frozen snapshot fields and files (section 3.2.2) of a `published` snapshot reject PUT/PATCH/DELETE (409, pointing at `/supersede`), for every role; the one exception is filling an empty `capture` field once (8.123 a). Derived fields are rejected from every client payload. A snapshot is superseded at most once; `supersedes` references a `published` snapshot of the same identity. |
| I22 | `verification.state == accredited` => exists `performed_by` actor with `accreditation.scope contains standard.code` and (`valid_until` null or >= `observed_at`). |
| I23 | `capture.markers` and `capture.fixtures` never satisfy I1 and are never read by a derivation (section 3.2.3). A `reinforcement_layout` record requires `position.snapshot_id` (its bar coordinates are in that snapshot's stored coordinates). |
| I24 | Evidence `attachments[]` of a `published` record: entries are never removed or reordered; a removal sets `removed {at, by_user_id, reason}` (`moderator(D)`, reason required) and deletes the file. `sha256` is computed server-side over the stored bytes. Same rule for snapshot photos after publish (section 3.2.2). |
| I25 | `identity.material` references an existing `materials._id`; `material_class_source == derived` => `material_class == materials[material].default_class` (recomputed when the material or its default changes); `assigned` values are never overwritten. |
| I26 | Evidence of an unpublished identity (section 3.1.5) cannot be published (409). `created_by_user_id` is server-set on create and never changed by a client. |
| I27 | `verification.state in {reviewed, accredited}` => `verification.by.user_id` is set, differs from `recorded_by_user_id` and from every `performed_by[].user_id`; `accredited` => `verification.note` non-empty. `self_attested` => some `performed_by[].user_id == recorded_by_user_id` (decision 8.12). |
| I28 | No evidence is created on a withdrawn identity (409, naming `duplicate_of` if set). On an identity with a terminal `exit` (`split`, `merged`, `recycled`, `disposed`), evidence needs `observed_at <= exit.at` (8.16). |
| I29 | `users.username` is lowercase and unique (decision 8.28); registration lowercases it and sign-in compares lowercase. |
| I30 | Every change to an authored or server-maintained field of an identity, snapshot or evidence record writes one `change_log` entry in the same request; entries are never updated or deleted except by redaction (names blanked) and purge (section 3.8, decision 8.36). |
| I31 | `origin.planned == true` => `origin.kind in {deinstallation, demolition}`; while planned, `exit.kind` is `recycled`, `disposed` or `lost` if set (8.104). |
| I32 | Quantity and batches (8.105, 8.110, 8.115): every later snapshot of **any** identity keeps v0's `quantity`; a correction may change it, but never below the sum of the published drawn children; `remaining >= 0` always (the draw check is atomic). A merge child never has a batch among its parents. While a batch is reserved, only the reserving user or `moderator(D)` draws from it. |

---

## 6. Type x representation matrix

Rows are `shape_class`. "Primary proxy" = what stage 3 fits by default from a mesh or point
cloud. Descriptors follow existing applicability plus the new `applicable_shape_classes`.
Reviewed against 6.14 (decision 7.10):

- **Any class accepts any source** --- mesh, point cloud, or an authored primitive (the web
  wizard's L x W x H box, a GH extrusion). The class is derived *after* upload, so it cannot gate
  uploads.
- **An authored primitive, if present, is the primary proxy**: never refitted, no residuals, no
  deviation maps; frame and class are derived from it.
- The frame (`frame`, `bbx`) is not in this table: every class gets one from stage 1 (section 4.3).
- A visual inspection (`condition_grade`, decision 7.9) applies to every class.

| shape_class | primary proxy (from mesh / cloud) | fit | deviation maps | geometric descriptors | typical evidence |
|---|---|---|---|---|---|
| **linear** | `cylinder` if the mid-span section is circular (RANSAC inlier >= 0.9); else `prism` from the mid-span section if its residual is within tolerance; else `box` | ransac (cylinder), section + lsq (prism), obb (box) | n sides + 2 caps; lateral unroll for cylinder | scores, radial (frame centre-plane section, no rest align), HKS | rebound, core, cover, UPV, reinforcement layout |
| **planar** | `prism` (outline x thickness) | frame thickness + `shapely.concave_hull` outline (6.11) | top, bottom, n sides | scores, radial (silhouette, rest-aligned), HKS | rebound, core (slabs), visual, reinforcement layout |
| **block** | `box` | obb (+ lsq refine) | 6 faces | scores, HKS | rebound, mass, density |
| **irregular** | `hull` | hull | single spherical concavity map | scores, HKS, `sas_vectors` (dataset-specific, kept) | mass, density, visual |
| **composite** (assigned only, I4) | `box` of the whole | obb | 6 faces | scores on the whole | any |

Composite `part` proxies drawn by hand have no entry surface in 0.6 (neither web nor GH bridge)
--> later.

**Variable resolution** --- global detail levels (8.23): preview, reduced, original; the
proxy is the "container" (Bernhard's term) with `fit.source` as the link to the original. Local
relevance is expressed by `proxies[].regions[]` (section 3.2.1): a **schema slot only** in this release
--- authored or later derived, consumed by nothing yet. The viewer and GH keep fetching global
LODs. An adaptive remesh from proxy + deviation maps driven by regions is a later subproject.

---

## 7. API surface

Unchanged routes are not listed. Permissions are the section 7.0 table; `D` = the target's dataset.
`consumed_filter=active|consumed|all` becomes `circulation=active|exited|all` (default `active` =
`exit == null`), plus `?exit_kind=`. `type` query params become `original_function`;
`shape_class`, `material`, `material_class` and `dataset` are filters everywhere `type` was
accepted; list endpoints apply the visibility rule (section 3.6) and hide withdrawn identities unless
`?include=withdrawn`. `condition` filters and
sort keys are removed; `UpdateComponentSnapshotModel.condition` is removed; the frontend's
`conditionBadgeClass` / `conditionLabel` read from the fold instead (badge rule section 2.6; label 0
"unusable as is").

### 7.0 Permissions (decision 6.5)

Enforced **only** on the backend, by one dependency `require_dataset_role(dataset_of(target),
role)`; the frontend merely hides controls. `admin` passes every check. D = the target's dataset
(identity --> `dataset`; snapshot / evidence --> their identity's). "Author" = `added_by_user_id` /
`recorded_by_user_id`.

| action | who |
|---|---|
| read `published` records | visibility rule section 3.6 |
| read `withdrawn` records | full: `member(D)` / `admin`; tombstone: anyone else the visibility rule admits (8.17) |
| read `draft` / `pending` / `rejected` | author; `moderator(D)`; `reviewer(D)` for pending evidence. An unpublished identity (section 3.1.5): its creator and `moderator(D)` |
| create identity in D, snapshot, evidence | `contributor(D)`; a child also needs read access to each parent (8.8) |
| submit `draft --> pending`; recall `pending --> draft` (8.18); resubmit `rejected --> draft` | author |
| edit an unpublished record (fields, files, photos, attachments) | draft: author or `moderator(D)`; pending: `moderator(D)`; rejected: nobody (8.18) |
| upload / replace / delete geometry files and photos | as "edit an unpublished record", **only while the snapshot is not `published`** (freeze rules: decision 6.6) |
| evidence attachments | unpublished record: as "edit an unpublished record"; published: `contributor(D)` or `moderator(D)` adds, `moderator(D)` removes with reason, tombstone entry kept (decision 7.3) |
| publish / reject / withdraw / reinstate (snapshot, evidence) | `moderator(D)`; publishing a child's **first** snapshot also ends its parents (split / merge, 8.8), so it needs `moderator` of every parent's dataset as well --- otherwise it waits in that dataset's queue |
| promote `current_snapshot_id`; `effective_from`, `shape_class` overrides; recompute a snapshot's derived fields | `moderator(D)` |
| PATCH identity metadata (`origin`, `material`, `original_function`, `is_public`, ...) | `moderator(D)`; while the identity is unpublished also its creator (8.9) |
| `exit`, `reenter`, `withdraw` identity | `moderator(D)` |
| `deinstall`, `undo-deinstall` (8.104) | `moderator(D)` |
| draw from a batch (8.105) | as "create identity"; while the batch is reserved only the reserving user or `moderator(D)` (8.110) |
| move identity D1 --> D2 (8.191) | `moderator(D1) and moderator(D2)`; refused while a snapshot or record of it is draft or pending; a public identity into an unreviewed dataset only as `admin` |
| reserve, `reenter`, undo `exit`, `deinstall`, `undo-deinstall`, add a photo or an attachment on a withdrawn identity, snapshot or record (8.190) | nobody: 409 "The component is withdrawn."; a moderator reinstates first |
| set evidence `verification` | `self_attested` / back to `unverified`: the recorder, unless a reviewer set the state; `reviewed` / `accredited` / any downgrade: `reviewer(D)` or `admin`, never the recorder or a `performed_by` user (8.12, I27) |
| supersede published evidence | `contributor(D)` (new record enters `pending`) |
| reserve | any authenticated user who can read the component, while it is not reserved |
| release | the reserving user, or `moderator(D)` (as 0.5) |
| manage D's members, D's `visibility` / `name` / `description` | `moderator(D)` |
| invite a user (8.14); add a member by exact email (8.20) | `admin` (any dataset, or none); `moderator(D)` (into D only) |
| search users (8.20) | `admin` |
| revoke an unused invitation | `moderator(D)` of its dataset, `admin`; its creator loses the right with the role (8.193) |
| create dataset (8.139) | any signed-in account with a verified e-mail address, up to `CSC_MAX_DATASETS_PER_USER` (admins: unlimited); the creator becomes `moderator` and `contributor` |
| delete a dataset (8.139) | `moderator(D)` or `admin`, only while D holds no identity |
| set `reviewed` on a dataset (8.139) | `admin` |
| fill the empty `document` fields of a published reinforcement layout (8.142 b) | `moderator(D)`; change-logged, once per field |
| add / remove attachments of a pending correction (8.142 a) | its author (and, as for any unpublished record, `moderator(D)`) |
| users; logs; `?purge=1`; actor redaction | `admin` |

### 7.1 Snapshots

```
POST   /identities/{id}/snapshots                  contributor(D): always creates status draft (immediate-promote branch removed)
POST   /snapshots/{sid}/supersede                  contributor(D): body = corrected snapshot; inherits effective_from (section 3.2.2)
POST   /snapshots/{sid}/submit                     author: draft --> pending      (replaces implicit pending on create); ?publish=1&promote=1 for moderators
POST   /snapshots/{sid}/recall                     author: pending --> draft (8.18)
POST   /snapshots/{sid}/resubmit                   author: rejected --> draft (I15; one in flight, I3b)
POST   /snapshots/{sid}/publish                    moderator(D): pending --> published (+ ?promote=1 to set current_snapshot_id; replaces /validate)
POST   /snapshots/{sid}/reject                     moderator(D): pending --> rejected (+ reason; replaces DELETE-as-reject)
POST   /snapshots/{sid}/promote                    moderator(D): set current_snapshot_id to this published, non-superseded snapshot
POST   /snapshots/{sid}/withdraw                   moderator(D): published --> withdrawn (+ reason, replacement_id?); the current one falls back to replacement_id, else the latest live one (published, non-superseded), else null (section 3.1.4, 8.17)
POST   /snapshots/{sid}/reinstate                  moderator(D): withdrawn --> published
DELETE /snapshots/{sid}                            author or moderator(D), only draft|pending|rejected (hard delete + files)
GET    /snapshots/pending                          moderation queue (replaces /pending-validation), filtered to the caller's moderated datasets
PATCH  /snapshots/{sid}                           per-field permission (section 3.2.2): draft --> author / moderator(D), pending --> moderator(D), everything but derived fields;
                                                  published --> moderator(D): mutable metadata, effective_from(+precision), shape_class / complexity override;
                                                  frozen field on a published snapshot --> 409 pointing at /supersede. Replaces PATCH /identities/{id}/current-snapshot
GET    /snapshots/{sid}/proxies/{i}/faces/{face}   deviation map PNG (16-bit RGB, decision 8.49); same visibility as the snapshot
GET    /snapshots/{sid}/proxies/{i}/mesh           the proxy as PLY / OBJ in stored coordinates (every primitive)
GET    /snapshots/{sid}/capture/fixtures/{i}.ply   fixture mesh (section 3.2.3); visibility of the snapshot
POST   /snapshots/{sid}/proxies/recompute          moderator(D); runs every stage of section 4.3 on one snapshot, stale or not
GET    /geometry/stale | /geometry/work/{sid}      admin: the geometry runner off the server (decisions 8.45, 8.51)
POST   /geometry/results/{sid}                     admin: a worker's derived fields + files; 409 when the inputs changed
GET    /geometry/failed                            admin: snapshots with a failed frame / class / proxy stage, stage and stored error text (decisions 8.60, 8.61); web /admin/geometry
GET    /identities/{id}/snapshots                  snapshot list; each row carries `geometry_failed` (a frame, class or proxy stage failed --- a flag, never the text; 8.60)
GET    /identities/{id}/changes                    member(D) / admin: change_log entries of the identity, its snapshots and evidence (section 3.8)
GET    /identities/{id}?as_of=<date>               the record as of a date (section 3.8); same for /snapshots/{sid}, /evidence/{eid}
GET    /identities/{id}/timeline                   merged: past_cycles, origin, deinstalled (8.104), snapshot states + corrections, evidence, exit
POST   /identities                                 contributor(D), + read access to each parent and the cut rules of 8.34: identity + v0 draft; a child
                                                  inherits every unit it does not state (section 3.1.2); a merge whose parents disagree on material /
                                                  original_function needs them stated (422). Replaces the 0.5 create.
                                                  A child whose only parent is a batch is a **draw** (8.105): `quantity` <= `remaining`,
                                                  else 409, checked at create and at first publish; while the batch is reserved only
                                                  the reserving user or moderator(D); a merge with a batch among its parents: 409 (8.110)
POST   /identities/{id}/deinstall                  moderator(D); body {at, at_precision, method?, performed_by?, notes?, kind?}; planned --> false;
                                                  propagates like a parent PATCH of `origin` to descendants that still inherit it (8.110)
POST   /identities/{id}/undo-deinstall             moderator(D); planned --> true while nothing is dated after `at` (else 409); propagates the same way
POST   /identities/{id}/exit                       moderator(D); body = exit block (replaces POST /consume); `merged` is server-only
DELETE /identities/{id}/exit                       moderator(D); undo a mistaken exit (replaces /unconsume); not for server-set split/merge while children exist
POST   /identities/{id}/reenter                    moderator(D); body = new origin; archives {origin, exit} to past_cycles (section 3.1.3)
POST   /identities/{id}/withdraw                   moderator(D); body = {reason, duplicate_of?} (section 3.1.4)
POST   /identities/{id}/reinstate                  moderator(D); clears `withdrawn`
POST   /identities/{id}/move                       moderator of source and destination; body = the destination dataset; change-logged (8.191)
DELETE /identities/{id}                            author or moderator(D) while nothing was ever published (I19); ?purge=1 admin only (body {confirm_id, reason})
DELETE /snapshots/{sid}?purge=1                    admin: any status (body {confirm_id, reason}); not the current snapshot
```

### 7.2 Evidence

```
POST   /identities/{id}/evidence                   contributor(D) --> status: draft (or pending with ?submit=1)
POST   /evidence/bulk                              contributor(D) of every target: [records] across one or more identities; validates all, inserts all or none (section 7.6)
GET    /identities/{id}/evidence                   ?method= ?tier= ?quantity= ?since= ?until= ?status= ?include=context,superseded
GET    /identities/{id}/properties                 identity block + outranked_evidence_ids; ?as_of=<iso> recomputes identity-scoped quantities over a time window (computed, not stored)
GET    /snapshots/{sid}/properties                 snapshot block (materialized as-of fold)
GET    /evidence/{eid}                             ?include=context; ETag/304
PATCH  /evidence/{eid}                             draft: author / moderator(D); pending: moderator(D) (all fields); after publish moderator(D) (`notes`, `position.description` only, I13)
DELETE /evidence/{eid}                             author or moderator(D), only in draft|pending|rejected (hard delete); published --> /withdraw (6.4)
POST   /evidence/{eid}/withdraw                    moderator(D): published --> withdrawn (+ reason); /reinstate reverses
POST   /evidence/{eid}/submit                      author: draft --> pending
POST   /evidence/{eid}/recall                      author: pending --> draft (8.18)
POST   /evidence/{eid}/publish                     moderator(D): pending --> published; freezes; recomputes properties
POST   /evidence/{eid}/reject                      moderator(D): pending --> rejected (+ reason)
POST   /evidence/{eid}/supersede                   contributor(D): body = full new record; server links supersedes/superseded_by on publish; new record enters as pending; 409 if a correction of eid is already open (I14)
PUT    /evidence/{eid}/verification                recorder (self_attested) | reviewer(D), four eyes (8.12): set state/note; server sets by/at; I22, I27 checked; recomputes properties
GET    /evidence                                   cross-catalog; ?dataset= ?method= ?quantity= ?min= ?max= ?status= ?verification=
                                                  ?recorded_by=me ?order=newest|oldest ?limit= (repeat-from-my-last-record, 7.6; decision 8.83)
GET    /evidence/pending                           moderation queue, filtered to the caller's moderated datasets
GET    /evidence/methods                           registry introspection
POST   /evidence/attachments                       multipart: one file + record_ids[] --- attaches one upload to several records (one stored copy per record, 7.3); max 25 MB per file, else 413 (8.82)
GET    /evidence/{eid}/attachments[/{index}]       list: visibility of the record; download: signed in + visibility of the record (anonymous --> 401, 8.13)
DELETE /evidence/{eid}/attachments/{index}         unpublished: author; published: moderator(D) + reason --> tombstone entry, file deleted
GET    /schema/evidence  /schema/create-evidence   codegen
```

Passport (`GET /identities/{id}/compose`) gains `identity.properties` (it is on the identity
document anyway) and an opt-in `?include=evidence`. Its shape follows this spec with no 0.5
aliases (section 8.0); 0.5 UserObjects are stopped by the client header (section 7.4) instead of being left to
misread it.

### 7.3 Public access

Anonymous readers of an `is_public` identity get `published`, non-superseded evidence only, with
actors projected to organization level. (CPR: free access for economic operators, clients, users
and authorities, Art 76(2)(e); levels of access, Art 76(2)(f); personal data, Art 77(1)(e).)
Photos served to anyone are EXIF-stripped at upload (section 3.5, decision 7.13). **Evidence
attachment files are never served anonymously** (decision 8.13): the public tier lists them
(`media_type`, `size`, `sha256`, `uploaded_at`) with "sign in to download", so a holder of a copy
can still check it against the checksum. Snapshot photos stay public. The upload control notes
that private persons, faces and number plates must be redacted before upload; nothing scans
file content.

### 7.4 Client identification (decision 6.7)

Clients send `X-CSC-Client: <client>/<version>`, e.g. `gh-userobjects/0.6.0.0`,
`web/0.6.0.0`. The backend keeps a minimum-version table per client kind (env
`CSC_MIN_CLIENT_VERSIONS`, e.g. `gh-userobjects=0.6.0.0,web=0.6.0.0`; unset = log only).
Decision 8.11:

| request | header |
|---|---|
| any write (POST / PUT / PATCH / DELETE), and any request with a login token | required: known client, version >= minimum, else **426 Upgrade Required** with a body naming the fix ("update via CSC_Update" / "reload the page") |
| anonymous GET / HEAD | optional --- the `/id/{uuid}` resolver, public components, curl / Python readers |
| a known client below its minimum | **426**, always |

Exempt: CORS preflight (`OPTIONS`), `/ghinterface/*` (the updater), `/docs`, `/redoc`,
`/openapi.json`, `/health*`, `/version`. The web frontend sets the header in its API client (server- and browser-side). The
header is logged per request; it is identification for compatibility, **not** authentication.

### 7.5 Identifier resolution (decision 6.9)

```
GET /id/{uuid}      frontend route AND API route, permanent --- never renamed, never moved
```

- `Accept: text/html` (a phone that scanned a tag, a browser) --> 302 to the component page.
- `Accept: application/json` --> 302 to `/identities/{uuid}/compose` (the passport).
- Withdrawn with `duplicate_of` --> **301** to `/id/{duplicate_of}`; withdrawn without --> the
  tombstone page / JSON (members of D: the full record, 8.17); `current_snapshot_id == null` -->
  the component page with "no current snapshot"; purged --> **410**; unknown --> 404 --- except for a
  signed-in caller with `contributor` in some dataset: the page "this tag is not in the catalog
  yet" with *New component* and *Cut from components* (the snapshot form, section 7.6; decision 8.87).
- A snapshot id the caller may see --> the component page of that snapshot,
  `/components/{identity}?snapshot={snapshot id}` (web page only; decision 8.201). A withdrawn snapshot the caller
  sees only as a tombstone --> `/components/{identity}` without `?snapshot=`. A snapshot the caller may not see counts
  as unknown.
- Visibility rules (section 3.6) apply after the redirect. A component the viewer cannot see does
  **not** hide behind a 404 (decision 8.11) --- whoever scans a tag holds the component: anonymous -->
  a page "this component is not public" with a sign-in link (callback to the component); logged in
  without access --> "you have no access to this component", without dataset details.
- Scanners (`identify`, `locate-by-id`, `transmit-id`, GH) accept a raw UUID **or** any URL whose
  last path segment is a UUID --- so a future URL-bearing tag works with no code change.
- Later (additive): `/id/{scheme}/{value}` for `identifiers[]`.

### 7.6 Entry surfaces (decision 7.1)

Evidence enters through **one web form**, reached from the component page --- on a phone right
after a tag scan (`/id/{uuid}` --> component page --> *Add evidence*) or on a desktop. The method
picker drives a method-specific sub-form from the registry (section 4.5). Three shortcuts, all ending in
one `POST /evidence/bulk`:

| shortcut | what it does | typical use |
|---|---|---|
| fan-out | one submission --> several atomic records (rule 1.3) | 3 rebound test areas on one component; one visual inspection noting spalling, cracking, corrosion |
| repeat from my last record | instrument, performers, standard, lab details prefilled from the user's latest record of the same method in the same dataset; dates default to now; readings / results always start empty | the next component of a site survey; the next core from the same lab report |
| apply to several components | one claim --> one record per selected component | an archival drawing or datasheet covering a whole batch of elements |

Field explanations are "?" popovers (tap on touch, hover/focus on desktop); their text is the
payload field descriptions served by `/evidence/methods` and `/schema/evidence`, never a
frontend copy.

**Files.** A shared file (one lab report for several cores) is uploaded once and attached to
every record the submission creates (`POST /evidence/attachments`, section 7.2). The visual-inspection
form takes photos **per observation** (decision 7.4): each fanned-out record gets the photos taken
for its observation; a photo showing several findings is attached to each. Inspection photos
document a finding and belong to the evidence record; **snapshot photos** stay a general
impression of the component, independent of its geometric representation. The camera / gallery
capture of the add-component wizard is reused.

**Position (decision 8.43).** `kind: none` + `description` is always enough (section 3.3.2);
optionally the user picks a point on the 3D viewer (tap or click), which sets
`position.snapshot_id` and `position.point` --- in the browser, without CAD software or
Grasshopper. Picking works on every representation the viewer draws: a mesh (ray hit), a point
cloud (nearest point within a screen tolerance) and an authored proxy (ray hit on the box /
prism). The **grid tool** lays a regular grid on a picked face: origin, two in-plane
directions, rows x columns and spacing, all in the snapshot's stored coordinates. It serves two
uses: the impact points of one rebound test area (A.1 `test_area.grid`, one reading per point)
and a set of test locations across a member (one record per point, the fan-out shortcut). The
viewer warns when a point falls closer to an edge than `min_edge_distance_mm`.

**Snapshots (decisions 7.5, 8.87).** One snapshot form with four modes --- steps details -->
size (an authored box from L x W x H) --> photos --> optional visual inspection (7.9, new
component only) --> submit; it replaces the 0.5 add-component wizard (reused parts: photo
capture, location, dimension inputs) --- reached from four places:

| entry point | reached from | creates |
|---|---|---|
| new component | scan an unused tag (`/id/{uuid}`, section 7.5); `/add-component` | identity + v0 |
| cut from ... | scan an unused tag, then the parent's tag(s); "Cut a component from it" on the parent's page | child identity; server inherits (section 3.1.2); publishing its v0 sets the parents' `exit` split / merged (section 3.1.3, 8.8) |
| new snapshot | component page | next number, `effective_from` = now unless set; only for a changed **shape** --- damage without shape change is evidence |
| correct | a published snapshot | superseding snapshot (section 3.2.2), prefilled, geometry kept unless dimensions are re-entered, same `effective_from` |

All four: `draft` --> photos --> `submit`; for a moderator, submit also publishes and promotes
(`?publish=1&promote=1`). The 0.5 edit form keeps only mutable metadata (`name`, `notes`,
`location`, `color`). **Deferred, planned:** mesh / point-cloud upload from the web (open: own
scanning app or import; source apps and formats; server-side processing of uploads).

Not in 0.6: spreadsheet-style entry sheet, CSV / lab-report import, GH evidence
components (one exception: `ReinforcementLayout` + generic `AddEvidence`, decision 7.8). There is no campaign entity (decision 7.2): the study is the dataset, the occasion is
stated by each record.

### 7.7 Datasets, materials, administration (decisions 6.4, 6.5, 6.10)

```
GET    /datasets                                   datasets the caller can see (section 3.6) + the caller's roles in each
POST   /datasets                                   signed in, verified e-mail (8.139); body = {name, description, visibility (default members)}; the slug comes from the name, the creator is moderator + contributor, the dataset starts reviewed: false; admin: body may carry the slug `id`, the dataset is reviewed and has no members; 403 beyond CSC_MAX_DATASETS_PER_USER
PATCH  /datasets/{did}                             moderator(D): name, description, visibility (_id immutable; `catalog` needs reviewed); admin: + reviewed
DELETE /datasets/{did}                             moderator(D) | admin: only while D holds no identity (409 + count), revokes open invitations --> {deleted, revoked_invitations} (8.139)
GET    /users/me                                   the caller: username, full_name, email, role, memberships, moderated_datasets, profile (organization, organization_ror, orcid, default_role)
PATCH  /users/me                                   the caller: full_name, organization, organization_ror, orcid, default_role; 422 names a bad field (8.133)
PUT    /datasets/{did}/members/{user_id}           moderator(D): body = {roles: [...]}; empty set = remove; the last moderator cannot be removed or demoted (409, except by an admin)
POST   /datasets/{did}/public                      moderator(D): body = {is_public, dry_run?}; every published, not withdrawn component of D public / private; --> {changed, skipped} (8.131); all components are validated first, one that fails stops the call with a 422 that names it (nothing written); refused 409 on a dataset that is not reviewed (8.139)
POST   /datasets/{did}/members                     moderator(D): body = {email, roles}; exact match --> added + notified, no account --> invitation (8.20)
GET    /users/search?q=                            admin: prefix search over username, name, email (member editor lookup, 8.20)
GET    /users                                      admin: + memberships per user; ?q= ?dataset= ?dataset_role= ?no_dataset=1 ?role= ?state=enabled|disabled|unverified ?invited=1 (8.21)
PATCH  /identities/{id}                            moderator(D) for metadata; `dataset` changes only through POST /identities/{id}/move (8.191)
GET    /materials                                  public: the controlled list (section 2.10)
POST   /materials                                  admin; `default_class` required (I25)
PATCH  /materials/{mid}                            admin; label, group, default_class, uniclass, notes, retired (_id immutable); re-derives material_class
DELETE /materials/{mid}                            admin; only while unreferenced (withdrawn identities count), else 409 + count (8.35)
POST   /materials/{mid}/merge                      admin; body {into}; moves every identity, re-derives derived classes, leaves an alias {_id, merged_into} (8.35)
POST   /actors/redact                              admin; GDPR redaction (section 3.1.4); also blanks the account's profile (8.133 g)
POST   /invitations                                admin | moderator(D): body = {emails: [...], dataset?, roles[], expires_days?}; mails one code per address (8.14)
GET    /invitations                                admin: all; moderator(D): D's; ?status=open|used|expired|revoked
DELETE /invitations/{iid}                          revoke while unused
POST   /auth/register                              body + code? --- open domain: as 0.5; otherwise the code must match an open invitation for that email
POST   /auth/password-reset                        anonymous: body {email}; always 202, mails a single-use token (8.124)
POST   /auth/password-reset/confirm                anonymous: body {token, new_password}; sets password_changed_at (8.124)
```

The `/admin` web area gains dataset CRUD and a per-dataset member / role editor (decision 6.5),
the materials list, and invitations (8.14; also from the member editor).

### 7.8 Exports (decisions 8.39, 8.44, 8.103; plan P10, before the cutover)

```
GET    /context/v1.jsonld                          public: the JSON-LD context (SOSA/SSN, PROV-O, BOT, QUDT, IFC, bSDD)
GET    /identities/{id}/compose?format=jsonld      the passport as JSON-LD: the same JSON plus @context, @id, @type
GET    /identities/{id}/export/cero                CERO (Turtle; ?format=jsonld): one value per CERO property
GET    /identities/{id}/export/pdf                 the human-readable passport summary (DIN SPEC 91484 section 8)
```

The photo credit of the current snapshot (`photo_credit`, 8.128) is exported: JSON-LD carries
`photo_credit` as `csc:photoCredit` with its `text` (`csc:text`) and, where the credit has one, its
`url`; the PDF passport prints it in the state block as "Photo credit" (a (c) in the text becomes the
copyright sign; the link only for http / https). A component without a credit exports neither.

All three read what the component read returns for the caller (section 3.6): the public tier for
a public viewer, people named in evidence only for members (8.13). The storage is unchanged ---
ontologies sit at the boundary (`ONTOLOGIES.md`).

- **Mapping columns.** Each vocabulary row names its counterparts: a quantity its QUDT unit,
  CERO property and bSDD / IFC property where one exists; `original_function` its IFC class;
  identity --> `bot:Element`, `construction_work` --> `bot:Building`, an evidence record -->
  `sosa:Observation` (a core: `sosa:Sample`), actors --> `prov:Agent`. The JSON-LD context and
  the CERO exporter both read these columns; a new ontology is a new column (and, where its
  shape differs, an exporter).
- **CERO.** One literal per CERO property on the component: the conservative bound of the folded
  range (as the CPR projection, section 10.3), the unit of the CERO property; provenance stays
  behind a link to the CSC record (`rdfs:seeAlso` to `/id/{uuid}`). Lossy by design.
- **PDF** (at most two pages, English): header (catalog number, name, QR code of `/id/{uuid}`,
  dataset, issue date, snapshot version); identity (original function, material and waste
  class, trade name, manufacturer, manufactured); origin and DGNB items (kind, date, place,
  works with construction method and year built, position, connections, detachability,
  material separability); current snapshot (preview image, dimensions, shape class, mass,
  condition grade); the folded properties (quantity, range, unit, n, source, verification);
  the evidence list (method, date, result, verification, attachment names); lineage and
  circulation (parents, children, exit, earlier cycles); footer (links to the JSON, JSON-LD
  and CERO editions, last change and number of change-log entries, generation time).
  Generated server-side with ReportLab.

### 7.9 History (swimlanes, decisions 8.140 g, h)

```
GET    /identities/{id}/history?depth=1|2&expand=groups|all     the lanes and events of a component and its relatives
```

The component is the middle lane (level 0), its parents lie above (negative levels), its children below
(positive); `depth` = generations in each direction (default 1, max 2; 422 beyond). Read access as
the component read (401 / 403 / 404 as there). Only projections of the documents are read.

```jsonc
{ "root": "uuid", "depth": 1, "expand": "groups",
  "lanes": [                                   // sorted by level, then catalog number
    { "id": "uuid", "level": -1, "role": "parent" | "piece" | "child", "visible": true,
      "catalog_number": 12, "name": "...",     // name of the current snapshot (else the latest the caller sees)
      "dataset": "slug", "withdrawn": false, "exited": false, "in_place": false,
      "events": [ ... ] },                     // time order, see below
    { "id": "uuid", "level": -1, "role": "parent", "visible": false, "label": "not visible" }
      // a stub: nothing else; a relative the caller may not see, or a lane beyond the first twelve is not a stub but counted in `more`
  ],
  "links": [ { "kind": "cut" | "assemble", "from": "parent uuid", "to": "child uuid",
               "at": "...", "precision": "day", "version_id": "uuid" } ],   // at / precision / version_id: the child's first snapshot, absent when the child is a stub
  "more": 0 }                                  // lanes left out beyond twelve (MAX_LANES)
```

- **Lanes.** The component first, then by distance (parents before children, then catalog number);
  at most 12 lanes, the rest only as `more`. A relative the caller may not see is a stub (`visible:
  false`, no content), and the walk does not continue through it. A withdrawn component the caller sees
  only as a tombstone (8.17) is a stub with `withdrawn: true`, `withdrawn_at` and `catalog_number`.
  A link is listed only where both lanes are kept: `cut` = the child has one parent, `assemble` = it
  has several (split / merge, 8.8); its place in time is the child's first snapshot (a correction keeps
  the place of the snapshot it corrects, 8.123 b).
- **Events** (`kind`, `at`, `precision`; `at` is `null` for an undated event, and those come first):
  `origin` (also the origins of earlier cycles, with `cycle`; `detail` = origin kind, `planned`),
  `version` (`id`, `version`, `status`, `name`, `corrected: true` on a snapshot a correction replaced,
  `corrects` = the id of what a correction replaces, `withdrawn`), `evidence_group` (default:
  records of one day and method, `count`, `ids`, `statuses`, `day`, `method`), `evidence` (with
  `expand=all`: one event per record with `id`, `method`, `status`, `quantity`, `corrected`),
  `exit` (also of earlier cycles), `withdrawal`. Withdrawn evidence is not listed. A snapshot or
  record appears only if the caller sees it in full (drafts: their author and `moderator(D)`).
- **Tiers.** An anonymous caller gets the public tier: full lanes only for public components, stubs for
  all others, no people anywhere (8.101); the response is sent with `Vary: Authorization`.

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

## 10. EU Construction Products Regulation & Digital Product Passport compatibility

Source: **Regulation (EU) 2024/3110** (recast CPR, in force 7 Jan 2025), Chapter X (Arts 75--80),
Art 3 definitions, Arts 14--15, 18, 21--22, 26, Annexes I, II, IV, V, VII; it delegates identifiers,
registry and portal to **Regulation (EU) 2024/1781** (ESPR) Arts 12--14. The construction DPP system
itself arrives by delegated act (Art 75(1)); mandatory use follows 18 months after that act
(Art 80(1)). Everything below is therefore *alignment*, not compliance: CSC should be able to
**emit** a passport-shaped record, not *be* one.

### 10.1 Where CSC stands in the regulation

| CPR concept | text | CSC reading |
|---|---|---|
| Used product | Art 3(20): not waste, installed at least once, and either (a) only checked/cleaned/repaired or (b) transformed in a way *non-essential* to performance | every CSC identity |
| Remanufactured product | Art 3(25): transformed in a way *essential* to performance | a CSC identity after a cutting / re-engineering snapshot chain, once a harmonised spec says the transformation was essential |
| Placing on the market | Art 3(5): "the first making available on the Union market of a used product **after a deinstallation**" | a CSC component handed to a reuse project --- unless directly reused |
| Direct reuse carve-out | Recital 34: "products directly reused in a construction work should not be considered as placed on the market again" | the research/prototype path stays outside the regulation |
| Who becomes the manufacturer | Art 26(2): whoever places a used or remanufactured product on the market takes on Art 22 obligations (DoPC, CE, DPP) | not CSC itself; **the operator who lists a component for reuse** --- CSC is their documentation tool |
| Rights vs. deinstaller | Art 21(3): that manufacturer may demand "information about the previous use of the product and about the process of deinstalling it" | CSC must be able to record the deinstallation *process*, not just a date |
| Life cycle of a used product | Art 3(53): starts "from the latest deinstallation from the construction work" | CSC's timeline origin for LCA is the deinstallation date |
| 3D-dataset | Art 3(11): "a set of numerical data describing the shape of an object by its outer dimensions and its cavities" | a CSC snapshot geometry, in the regulation's own words |
| Product type | Art 3(27): "the abstract model of individual products ... which exclude any variation with regard to performance" | **the impedance mismatch** (section 10.2) |

### 10.2 The product-type mismatch

The CPR and the DPP are built on *product types* (one passport per type, serial/batch optional,
Art 22(5), Annex V 1(a)). A reclaimed component is unique: each identity is a product type of one.
Consequences, and how CSC absorbs them:

- **Unique identification code of the product type** (Art 22(5), 18(2)(d)) <-> `catalog_number`
  (`CSC-000042`) --- human-facing, monotonic, never recycled, already on the QR label.
- **Batch or serial number** <-> `identity._id` (UUID); a `snapshot.quantity > 1` batch is the one
  case where several physical items share a type.
- **Persistent unique identifier + data carrier** (Art 77(1)(a--c), 79(1) --> ESPR Art 10(1)(c),
  Annex III: identifier and carrier per ISO/IEC 15459-1..6 until harmonised standards are cited;
  since Decision 2026/1736, EN 18219 (five identifier schemes, two of them --- `did:web` and DOI
  --- without an issuing agency) and EN 18220 (the carrier encodes an EN 18219 identifier)) ---
  CSC's UUID is *persistent* but follows none of these schemes. **Decided (8.37):** tags keep the UUID; when
  an EN 18219 identifier is needed, each published identity gets a DOI (scheme 5) in
  `identifiers[]`, not a `did:web` (domain-bound). **Decided (6.9):** the data carrier (QR/NFC tag) keeps encoding the **raw
  UUID** --- host-independent by construction; no domain can be guaranteed forever. Resolvability
  is a *server* capability, not a label property: the permanent route `/id/{uuid}` (section 7.5).
  Moving hosts = DNS / redirect, never relabelling. ESPR compatibility later = (a) an
  `identity.identifiers[]` slot `{scheme: "gs1_sgtin" | "espr" | "din_spec_91484" | ..., value,
  issued_by, issued_at}` (deferred, additive), (b) `/id/{scheme}/{value}` resolving those, (c) if a
  regulation ever demands a URL carrier, a second tag whose URL still ends in the same UUID.
- **Declared use** (Art 3(22), Annex V 1(c)) is set by the manufacturer *at placing on the market*
  --> an export-time / design-time field, never on the identity (same reasoning as
  `original_function`, section 2.1).

### 10.3 Field-level mapping --- DPP content (Art 76(2)(a)) --> CSC

| CPR requirement | CSC field / mechanism | status |
|---|---|---|
| Annex V 1(a) unique ID code + serial | `catalog_number` + `_id` | exists |
| Annex V 1(b) product category / **Annex VII product family** | `identity.cpr_product_family` (int 1--36), derived from `original_function` x `material` (concrete --> 1 or 26; steel --> 20; timber --> 13; masonry --> 17; **rubble/aggregate --> 24**; prefabricated components --> 34), overridable | **deferred** (additive, 6.8) |
| Annex V 1(d) nominal dimensions | `bbx` --- extents along the snapshot `frame` (section 4.3 stage 1); primary proxy `params` for the shape | **in 0.6** |
| Annex V 1(f) estimated service life (durability) | quantity `service_life` (years, identity scope, tiers archival/heuristic) | **deferred** (additive, 6.8) |
| **Annex V 1(h) "date and place of the latest deinstallation"** | `identity.origin` (section 3.1.1) when `origin.kind == "deinstallation"`; empty otherwise. Covers Art 21(3) (`method`) and Art 18(2)(a) (`at` at `year` precision). Named `origin`, not `deinstallation`, because most of the 0.5 catalogue was never installed (offcuts, demolition rubble) --- calling it deinstallation would be false | **decided (6.1)** |
| Annex V 7 certificates / validation reports from notified bodies | evidence `attachments[]` (7.3) + `performed_by[]`; `actor.accreditation {scheme: iso_17025 \| notified_body, id, body, scope, valid_until}` makes accreditation machine-checkable and gates `verification.state: accredited` (I22) | **in 0.6 (6.8)** |
| Annex V 9(a--b) declared performances: one value / level / class per essential characteristic, or `NULL` | the `properties` fold, projected: each quantity carries `cpr_essential_characteristic: {standard, name, kind: level\|class}`; projection rule = **conservative bound of the range** (lower bound for strength, upper for hazard), `NULL` when no evidence. The catalog *proposes*, the manufacturer declares | fold **in 0.6**; mapping + projection **deferred** (6.8) |
| Annex V 9(c) + Annex II: 19 environmental essential characteristics (climate change total/fossil/biogenic/LULUC, ozone, acidification, eutrophication x3, POCP, ADP x2, water, PM, radiation, ecotox, human tox x2, land use), phased 2026/2030/2032 | a quantity family `env_*` (identity scope), source tier **`calculated`** (new tier: values from an LCA tool / Oekobaudat, not observed), life cycle starting at `origin.at` when `origin.kind == deinstallation` (Art 3(53)) | **deferred** (additive, 6.8) |
| Annex IV 1.2(e) main materials used | `material` + `material_class` (EU List of Waste ch. 17) + `trade_name` (section 2.10); `secondary_materials[]` deferred | **decided (6.10)** |
| Annex IV 2.7 recommendations for repair / deinstallation / reuse / remanufacturing / recycling | `identity.reuse_guidance` free text, or an evidence kind `expert_recommendation` | **deferred** (additive, 6.8) |
| Art 22(3) technical documentation | passport (`compose`) + evidence + snapshots + provenance graph --- *is* the technical documentation | exists |
| Art 76(2)(a)(vii) data carriers of **key parts** (Art 3(16)) | a `composite` snapshot's `part` proxies, or child identities via `parent_identities` | exists in principle |
| Art 3(20)/(25) used vs. remanufactured | `identity.processing_level in {checked_cleaned_repaired, non_essential_transformation, essential_transformation, unknown}` --- assigned (the essential/non-essential call depends on the harmonised spec), with the snapshot chain as the evidence | **deferred** (additive, 6.8) |

### 10.4 System-level requirements the design already meets or must meet

| CPR / ESPR requirement | CSC design response |
|---|---|
| Art 77(1)(d) open standards, machine-readable, structured, searchable, transferable, no vendor lock-in | JSON Schema at `/schema/*`, UCUM units, IFC-name vocabularies, Uniclass codes; IFC/IfcOpenShell export as a projection |
| Art 75(2)(a) interoperable with **BIM** | `original_function` = IFC class names; proxies map to `IfcExtrudedAreaSolid` (prism/box/cylinder) and `IfcTriangulatedFaceSet` (mesh); properties export as a PSet |
| Art 75(2)(c), 76(2)(f), 78(f) tiered access rights per actor class | `is_public` + auth + `reviewer` + admin/moderator; `status == published` is the public tier |
| Art 77(1)(e) no end-user personal data without GDPR consent | actor projection: organization-only for anonymous readers (section 3.3.1); `email` never in lists; attachment files never served anonymously (8.13) |
| Art 78(h) data authentication, reliability, integrity | `etag` hashes; supersession instead of edits (section 3.3.4); server-recomputed derived values; signed evidence records **deferred** (additive, 6.8) |
| Art 75(2)(i) system available **25 years** after last placing; operator keeps passport >= **10 years** | **retention rule:** `published` snapshots and evidence are never hard-deleted --- `DELETE` becomes a tombstone (`status: withdrawn`, reason, by, at) that keeps the document and its files. Draft/pending/rejected may be hard-deleted. An ever-published identity is never deleted: it `exit`s (physical, section 3.1.3) or is withdrawn (record, section 3.1.4); only the admin purge (410 stub) removes one |
| Art 75(2)(e) arrangements for **updating** the passport of an existing product | snapshots + evidence supersession + fold recompute --- the update model is the whole point of section 3--4 |
| Art 75(2)(j) "availability of information for the reuse and remanufacturing of products" | CSC's purpose; the timeline (section 7.1) is the human-readable form |
| Art 15(2) environmental performance calculated with Commission software | out of scope for CSC; the `env_*` quantities are inputs/outputs of that step, tier `calculated` |
| Art 14 exemption: custom-made / non-series products installed by the manufacturer in a single identified work | most research reuse projects fall here --> no DoPC, no DPP obligation --- but the record should still be exportable |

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

### 10.6 The wider EU product-passport landscape (researched 2026-09-12)

The CPR does not define its passport's plumbing; it inherits it. What CSC must track, in order
of how directly it binds:

| instrument | status (Sep 2026) | what it fixes | CSC consequence |
|---|---|---|---|
| **ESPR --- Reg. (EU) 2024/1781**, Arts 9--15 + Annex III | in force; DPP registry to be set up by the Commission by **19 Jul 2026** (Art 13); product-group delegated acts pending | the DPP *framework*: data requirements, unique product / operator / facility identifiers (Art 12), registry (Art 13), web portal (Art 14). CPR Art 79 applies these to construction products | `identifiers[]` (section 10.2) must hold an ESPR-registry-issued identifier once it exists; the QR on the component is the ESPR data carrier |
| **EN 182xx family --- CEN/CLC JTC 24** ("Digital product passport: framework and system", standardisation request M/604) | first six published **27 May 2026**, cited in the OJ **15 Jul 2026** (Implementing Decision (EU) 2026/1736); two still to be cited | EN 18216 data exchange protocols ; **EN 18219 unique identifiers** ; **EN 18220 data carriers** (optical 2D, RFID, NFC) ; **EN 18221 data storage, archiving, persistence** ; **EN 18222 APIs for passport lifecycle management and searchability** ; EN 18223 system interoperability ; EN 18239 access rights, security, confidentiality ; EN 18246 data authentication, reliability, integrity | these are the *technical* targets for section 10.4: identifier syntax (18219), QR payload (18220), archiving (18221: every change archived, point-in-time retrieval, a backup service provider; the 25 years come from CPR Art 75(2)(i)), the API surface an export must speak (18222), tombstones + hashes (18246). **Obtain 18219/18220/18221/18222 before implementing `identifiers[]` and the export.** |
| **CIRPASS-2** (Digital Europe, May 2024 -- Apr 2027) | running; 13 lighthouse pilots, one of them **construction, led by Cobuilder** | the reference pilot for a construction DPP; will produce the de-facto data model the delegated act inherits | watch item; the pilot's construction data model (Cobuilder's "Define"/bSDD-based dictionary) is the likeliest shape of Recital 92's "common data dictionary" |
| **EN 15804+A2** (EPD core rules) | established | the 13 core + 6 additional environmental indicators | **CPR Annex II (a)--(m) = the 13 core, (n)--(s) = the 6 additional --- a 1:1 match.** The `env_*` quantities (section 10.3) should carry EN 15804 indicator codes (GWP-total, GWP-fossil, GWP-biogenic, GWP-luluc, ODP, AP, EP-freshwater, EP-marine, EP-terrestrial, POCP, ADP-minerals&metals, ADP-fossil, WDP; PM, IRP, ETP-fw, HTP-c, HTP-nc, SQP) as their `unit`-adjacent identifier. Used products: modules from the latest deinstallation only (Art 3(53), Recital 36). Data source candidates: Oekobaudat (`docs/adr/FUTURE.md`), ISO 22057 EPD data templates |
| **EPBD --- Dir. (EU) 2024/1275** | renovation-passport schemes by **29 May 2026** (Annex VIII); digital building logbooks where available; whole-life-carbon disclosure per EN 15978 / Level(s) 1.2 | the *building-side* twin of the product passport: what the component is deinstalled *from* and installed *into* | `origin.construction_work.identifier` / `exit.construction_work.identifier` (section 3.1.1) should be able to carry a building identifier that a digital building logbook would recognise; a design's WLC (computed outside CSC, 7.11) needs each component's `env_*` |
| **Level(s)** (EU building sustainability framework) | established, voluntary | indicator 1.2 life-cycle GWP, 2.1 bill of quantities/materials, 2.4 design for deconstruction & reuse | CSC components are exactly Level(s) 2.4's input; a GH definition over fetched catalog data could produce a 2.1 bill of materials (designs are not stored in CSC, 7.11) |
| **Battery Reg. (EU) 2023/1542** | battery passport mandatory **Feb 2027** | the first live DPP --- the working reference for registry, access tiers, QR resolution | implementation patterns only; no data overlap |
| **Waste Framework Dir. 2008/98/EC** | established | end-of-waste: a component is a *product* only if it "is not waste or has ceased to be waste" (Art 3(20)/(25)) | `origin` should be able to record the end-of-waste basis (never waste / ceased to be waste + reference) --- **deferred** (additive optional field on `origin`, 6.8) |
| **DIN SPEC 91484:2023** | published; German, voluntary | pre-demolition audit data set for reusable products | national precursor of Annex V 1(h) + Annex IV; cross-check pending (section Sources) |

Not yet law, watch: the Commission's announced **Circular Economy Act** (expected 2026) and any
CPR delegated act under Art 75(1) --- the latter is the single event that turns section 10 from
alignment into obligation, and starts the Art 80 clocks (system live +6 months, obligations
+18 months).

**Practical reading for CSC:** the identifier, data-carrier, persistence and API standards now
exist as ENs; the construction-specific data dictionary does not. So: build to EN 18219/18220/
18221/18222 now (stable and cited; presumption of conformity with ESPR Arts 10--11), follow
EN 18246 once it is cited (not cited as of 2026-10-02), keep the field vocabulary IFC/EN 15804/UCUM-
based so it can be mapped when the dictionary lands, and treat the CIRPASS-2 construction pilot
as the early signal for that dictionary.

---

## Appendix A --- Evidence payloads

All payload models: `extra = "forbid"`. Server recomputes and cross-checks marked fields.

### A.0 Domain notes (from the retired 0.5 measurements draft)

Why the two reference payloads look the way they do. The standards define what a result is;
the schema stores enough to re-check it. Checked against the full texts on 2026-10-02
(`SOURCE_CHECK_2026-10-02.md`); the payload changes that check calls for are open topic O17.

**Rebound hammer (EN 12504-2:2021; interpretation EN 13791).**

- EN methods only in 0.6; the ASTM variants (C805, C42, C39) are a later, additive method (8.40).
- A result belongs to a **test location**, not to one impact: at least 9 valid readings, impacts
  >= 25 mm apart and >= 25 mm from any edge.
- The reported value is the **median, as a whole number**. If more than 20 % of the readings
  deviate by more than 25 % from the median, the whole set is discarded. The rule is only
  auditable if every reading survives, so rejected readings are flagged, never deleted.
- **Impact direction** (horizontal, vertically down / up, inclined) needs a correction; store the
  raw direction and whether the correction was applied.
- **Hammer type:** N (2.207 Nm), L (0.735 Nm), NR / LR (recording), and energy-based digital
  hammers that report a **Q-value**. Q and R are different quantities and are never aggregated
  together.
- **Surface state** changes the number: ground vs. as found, dry / damp / wet, carbonation depth,
  member age, surface temperature (hammer use 0--50 deg C). The member must be >= 100 mm thick
  and firmly fixed; smaller elements only if firmly supported. **Calibration:** five anvil readings
  before and after each series, within +-3 of the manufacturer value.
- **The rebound number is not a strength** (EN 12504-2, note 2). EN 13791:2019 converts it only
  through a correlation with cores taken at the same test locations (>= 8, better 10 pairs;
  extrapolation <= 4 MPa; a single-location estimate is the lower 5 % prediction bound). Without
  cores, the German national annex (DIN EN 13791/A20:2022-04, NA.8.5) assigns only a strength
  *class* from the median R or Q, N-type hammer, not on fire / frost / chemically attacked
  surfaces, not with carbonation > 5 mm unless ground off. Raw and converted values are
  different facts (rule 3, section 1); the conversion is a `derived[]` result with its model
  named.

**Drilled core in compression (EN 12504-1:2019, EN 12390-3:2019, machine EN 12390-4, assessment
EN 13791).** Three acts at different times:

1. **Sampling** --- the core is drilled out of the component: diameter (typically 50 / 100 / 150 mm),
   position, orientation to the casting direction, wet / dry drilling, date.
2. **Specimen preparation** --- measured diameter, lengths as drilled and prepared, end
   preparation (ground / capped / sawn), length-to-diameter ratio (2:1 class 1.95--2.05, 1:1
   class 0.90--1.10), estimated maximum aggregate size, mass, density, storage (sealed or
   water), visible defects. A bar in or near the core axis rejects the core (redrill); a
   transverse bar is recorded (diameter, position in mm) and assessed separately.
3. **Testing** --- loading rate 0.6 +- 0.2 MPa/s, maximum load F, cross-section A_c,
   f_c = F / A_c to 0.1 MPa with A_c from the mean diameter, failure type (unsatisfactory
   patterns are recorded by the letter of the closest figure in EN 12390-3), test date, age at
   test.
4. **In-situ strength** (EN 13791:2019) --- f_c,is is the 2:1-core equivalent; 1:1 cores x core
   length factor 0.82 (normal concrete). Diameter >= 75 mm, >= 50 mm only if impractical (then
   1:1 and three cores per location). In Germany (A20, NA.7) a 1:1 core of 50--150 mm equals a
   water-stored 150 mm cube, a 2:1 core of 75--150 mm a 150 x 300 mm cylinder.

Consequences: the record carries both times --- `sampled_at` (when the *component* was in the
sampled state; SOSA `phenomenonTime`) and `observed_at` (when the number was produced;
`resultTime`) --- and context resolves at `sampled_at` (section 4.1). Hand-entered lab data
fails most often by transcription, hence the server recomputing F / A and the l/d class. Coring
is destructive; the record is the event and no snapshot is created (decision 1.5).

**Data-model alignment.** The envelope follows the *shape* of W3C/OGC SOSA/SSN, not its RDF:
the identity is the feature of interest, a core is a `sosa:Sample`, crushing it is an
observation on the sample whose ultimate feature of interest is still the identity. Attribution
follows W3C PROV-O (entity / activity / agent). UCUM for units, ORCID for persons, ROR for
institutions make it machine-resolvable at no cost.

### A.1 `rebound_hammer` (EN 12504-2:2021)

```jsonc
{
  "instrument": {
    "hammer_type": "N" | "L" | "NR" | "LR" | "Q_N" | "Q_L",
    "manufacturer": "...", "model": "...", "serial": "...",
    "impact_energy_nm": 2.207,
    "last_calibration_at": "2026-01-15",
    "anvil_check": {                                     // 5 readings each, within +-3 of `expected` (12504-2, 7.1.2 / 7.3)
      "expected": 80,
      "before": { "performed_at": "...", "readings": [80, 81, 79, 80, 80] },
      "after":  { "performed_at": "...", "readings": [80, 80, 79, 81, 80] } | null,
      "second_anvil": { "expected": 62, "readings": [...] } | null,   // the softer anvil 12504-2:2021 recommends
      "correction_factor": 1.0
    } | null
  },
  "test_area": {
    "label": "TA-1",
    "surface_preparation": "ground" | "as_found",
    "surface_condition": "dry" | "damp" | "wet",
    "carbonation_depth_mm": null, "surface_temperature_c": 14.0,
    "min_spacing_mm": 25, "min_edge_distance_mm": 25,
    "grid": {                                          // optional, decision 8.43: the impact points
      "origin": [x,y,z], "u": [1,0,0], "v": [0,1,0],    // first point and unit directions on the face (stored coordinates of position.snapshot_id)
      "rows": 3, "cols": 3, "spacing_mm": 30
    } | null,
    "member_thickness_mm": 180,
    "support": "fixed_in_structure" | "clamped" | "loose"   // < 100 mm or loose: only if firmly supported (12504-2, 6.1)
  },
  "impact_direction": "horizontal" | "vertically_down" | "vertically_up" | "inclined",
  "impact_angle_deg": null,
  "readings": [44, 42, 41, 45, 43, 42, 40, 44, 43],      // all, in order
  "reading_unit": "1" | "Q",
  "rejected_reading_indices": [],                          // flagged, never deleted
  "outlier_policy": "en_12504_2" | "none",
  "set_discarded": false,                                  // server: EN rule >20% deviate >25% from median
  "n_valid": 9,
  "median": 43,                                            // server-computed, whole number
  "direction_correction_applied": false,
  "deviations": null                                      // deviations from the standard (mandatory report item)
}
```

Validation: `len(readings) >= 9` (EN 12504-2); `median` and
`set_discarded` recomputed server-side and must match; `reading_unit == "Q"` <=>
`hammer_type in {Q_N, Q_L}`; `summary.quantity` = `rebound_number` or `q_value` accordingly;
**never** a strength. Strength estimates go in `derived[]` with a named model. `anvil_check`
readings outside +-3 of `expected` --> warning on the record. `support: loose` with
`member_thickness_mm < 100` --> warning (the standard asks for a firm support). With a
`grid`: `rows x cols == len(readings)`, `readings[i]` belongs to grid point i (row by row),
`spacing_mm >= min_spacing_mm`, `u` and `v` orthogonal unit vectors, `position.kind: region`
with `position.point` = the grid centre; the server derives the points, the client never sends
them.

**Rebound-derived strength (`derived[]`, decision 8.41).** Two model kinds:

- `din_en_13791_a20_na6` (R, N-type hammer) / `din_en_13791_a20_na7` (Q): quantity
  `concrete_class`, the **class the user reads from the German annex table** for the median;
  the model's `note` names the table row. The server keeps no table values (DIN copyright) and
  checks only the conditions: hammer N or Q_N, `carbonation_depth_mm <= 5` (or
  `surface_preparation: ground`), median present, no `set_discarded`. Fire / frost / chemical
  attack are the user's declaration (`deviations` or a visual inspection).
- `en_13791_correlation`: quantity `compressive_strength_in_situ`, the lower 5 % prediction bound
  of a site correlation from >= 8 rebound / core pairs at the same locations, extrapolation
  <= 4 MPa. A pair is a core whose `sampling.paired_rebound_id` names the rebound record taken at
  its drill spot (decision 8.42). The correlation itself is made outside CSC in 0.6;
  `model.reference` names it and the report is an attachment.

### A.2 `core_compression` (EN 12504-1:2019, EN 12390-3:2019)

```jsonc
{
  "sampling": {
    "cored_at": "...",                                      // --> envelope sampled_at
    "paired_rebound_id": "uuid" | null,                    // decision 8.42: the rebound record taken at this drill spot
    "drill_diameter_mm": 100, "drilling_method": "wet" | "dry",
    "orientation_vs_casting": "perpendicular" | "parallel" | "unknown",
    "operator": { /* actor */ } | null,
    "hole_repaired": false
  },
  "specimen": {
    "label": "C-03",
    "measured_diameter_mm": 99.6,
    "length_as_drilled_mm": 215.0, "length_prepared_mm": 199.2,
    "end_preparation": "ground" | "capped" | "sawn" | "none",
    "length_diameter_ratio": 2.0,                         // server-computed
    "ld_class": "2:1" | "1:1" | "other",                  // server: 2:1 iff 1.95--2.05, 1:1 iff 0.90--1.10
    "mass_g": 3712.0, "density_kg_m3": 2382.0,
    "max_aggregate_size_mm": 16,                          // estimated; d / Dmax < 3 biases the result
    "storage": "sealed" | "water",                        // EN 12504-1: sealed container, or water >= 48 h at 20 +- 2 deg C
    "reinforcement": [                                    // empty = none seen
      { "orientation": "transverse" | "longitudinal", "diameter_mm": 10, "position_mm": 45 }
    ],
    "valid_for_strength": true,                           // server: false with a longitudinal bar (redrill)
    "defects_note": null
  },
  "test": {
    "tested_at": "...",                                     // --> envelope observed_at
    "machine": { "manufacturer": "...", "model": "...", "serial": "...", "class": "EN 12390-4", "last_calibration_at": "..." },
    "loading_rate_mpa_s": 0.6,                            // warn outside 0.4--0.8
    "max_load_kn": 298.4, "cross_section_area_mm2": 7791.0,
    "failure_type": "satisfactory" | "unsatisfactory",
    "failure_type_code": null,                            // letter of the closest unsatisfactory pattern, EN 12390-3 Fig 2 / 4
    "age_at_test_days": 7
  },
  "result": {
    "fc_core_mpa": 38.3,                                  // server: F/A within 1 %
    "ld_correction_applied": false,
    "fc_is_cyl_mpa": 38.3 | null,                         // server: 2:1 core = f_c,is; 1:1 core x 0.82 (normal concrete)
    "fc_is_cube_mpa": null,                               // server: German NA.7 --- 1:1 core 50--150 mm = water-stored 150 mm cube
    "conversion_basis": "EN 13791:2019 + DIN EN 13791/A20:2022-04" | null
  },
  "deviations": null                                      // deviations from the standard (mandatory report item)
}
```

`summary` = `{compressive_strength, fc_core_mpa, MPa, measured}`. In-situ conversions go in
`derived[]`. A longitudinal bar makes the core invalid for strength: the record stays (the
core was taken), `valid_for_strength: false`, and the fold skips it; a transverse bar is
recorded and the result kept. `paired_rebound_id`: same identity, method `rebound_hammer`,
its `observed_at` not after `cored_at`, not `set_discarded`; one core per rebound record.
Diameter < 75 mm --> warning (EN 13791: only when larger cores are
impractical, then 1:1 and three cores per location). Context resolves at `sampled_at`.

### A.3 Non-instrumental kinds

```jsonc
// archival_document
{ "document": { "title": "...", "date": "1968-03", "kind": "drawing" | "spec" | "report" | "photo" | "ce_marking" | "ue_mark" | "type_plate" | "declaration_of_performance" | "other", "reference": "...",
                "url": "https://..." | null, "retrieved_at": "2026-10-05" | null },   // 8.106: http(s) only; the date the link was read
  "claim": { "text": "B225", "interpretation": "..." } | null }
// summary: {concrete_class, range: ["B225"], claimed}  or  {compressive_strength, range:[18,28], MPa, claimed}
//          or none (8.106): a **document** --- documents the component, never enters the fold; the only method whose summary is optional

// visual_inspection
{ "observations": [ { "quantity": "spalling", "value": 1, "note": "..." } ] }   // value = severity 0--3 for findings, grade 0--3 (3 good) for condition_grade (section 2.6)
// summary: {spalling, value: 1, ordinal, claimed}   --- one evidence record per observed quantity (atomic rule)
// inspection photos are this record's attachments (decision 7.4), never snapshot photos; `photos_attached` removed (derivable)

// era_heuristic
{ "basis": "construction_year" | "region_practice" | "typology", "year": 1968, "source": "..." }
// summary: {compressive_strength, range:[18,28], MPa, claimed}

// manufacturer_datasheet
{ "manufacturer": "...", "product": "...", "reference": "..." }
```

### A.4 `reinforcement_layout` (decision 7.8)

```jsonc
{
  "basis": "drawing" | "scan" | "exposed",            // --> source tier: archival | ndt | visual
  "document": { "title": "...", "date": "1974-05", "reference": "...", "url": null, "retrieved_at": null } | null,   // for basis == drawing; url / retrieved_at as A.3 (8.106); the drawing itself is an attachment (7.3)
  "instrument": {                                     // basis == scan (prEN 12504-5, 7.2)
    "kind": "covermeter" | "radar" | "other", "manufacturer": "...", "model": "...",
    "last_calibration_at": "...", "site_calibration": "..." | null
  } | null,
  "accuracy_note": null,                               // e.g. "size and cover +-20 %, neither known"
  "bars": [
    { "spec": "BSt III", "diameter_mm": 8,
      "diameter_known": true,                          // scan: known from a drawing / exposure, or assumed
      "cover_mm": null,                                // scan: measured cover
      "points": [[x,y,z], ...] }                        // open centreline polyline, in the stored coordinates of position.snapshot_id
  ]
}
// summary: {rebar_diameter, range: [min, max] over bars, mm, claimed (drawing) | measured (scan, exposed)}
// steel grade into the fold, if wanted: a separate `rebar_spec` claim sharing the attachment (7.1 fan-out)
```

`accuracy_note` is private to signed-in users: anonymous callers never get it, on any route (RL10).
A published layout cannot be edited, but a `moderator(D)` may fill the **empty** fields of its
`document` once with `PATCH /evidence/{id}` (body exactly `{"payload": {"document": {...}}}`; the
`title` is required when the layout has no document yet; a set field changes only through a
correction; the change is logged, 8.142 b). A correction (`POST /evidence/{id}/supersede`) carries
the live attachments of the record it replaces as hard links (a copy where the file system cannot
link) and accepts further files; its author may remove one before publishing (8.142 a). A layout's
`position.kind` is `none` (with the `snapshot_id`; the bars carry their own positions); stored
layouts with `region` are converted by `scripts/db_maintenance/layout_position_none.py` (dry run
by default, `--apply`, idempotent; the description is kept, 8.142 c).

One record per source: a drawing, a scan survey, one exposure. Viewers draw the bars on the
snapshot named by `position.snapshot_id`; a new snapshot (new coordinates) needs a new layout record. GH: the
`ReinforcementLayout` builder (curves + spec + diameter, `DocumentUrl` / `DocumentRetrievedAt` for the drawing)
posted by the generic `AddEvidence` component --- the one evidence path in the 0.6 bridge. Its optional
`ComponentPassport` input maps curves drawn on a moved component back to the stored coordinates: with the passport's
client-side `csc_placement` Q the points go placed --> stored through the inverse of `placement_transform(Q)`
(8.98) and `SnapshotID` comes from the passport (a different explicit `SnapshotID` is an error). Document units are taken as millimetres, 1:1, like the
`Fetch...Geometry` components and `ApplyFrame` do: nothing is scaled, a document in another unit only gets a
warning (all components become unit-aware in a later task). `FetchReinforcementLayout` reads the
records back (`GET /identities/{id}/evidence?method=reinforcement_layout`, `status` as the API offers): one
polyline per bar, one tree branch per record, newest first, the passport's placement applied to the layouts of
its own snapshot (stored --> placed, as for the mesh), layouts of another snapshot in their stored coordinates
with a warning.

---

## Appendix B --- Proxy primitives

All placements: right-handed, origin at the primitive centroid, `z` along the primitive's
principal (extrusion / axis) direction, coordinates in mm in the snapshot's stored geometry
coordinates (the coordinates named by `capture`, section 3.2.3; never transformed).

| primitive | `params` | faces (`face_id`) | UV per face |
|---|---|---|---|
| `box` | `{ "size": [sx, sy, sz] }` | `+x -x +y -y +z -z` | orthographic on the face plane, u/v along the two in-plane axes |
| `prism` | `{ "profile": [[x,y],...], "holes": [[[x,y],...]] \| null, "height": h }` | `top`, `bottom`, `side_<k>` for k in 0..n-1 (edge k of profile) | caps: orthographic in xy; side k: u along edge k, v along z |
| `cylinder` | `{ "radius": r, "height": h }` | `top`, `bottom`, `lateral` | caps: polar (r, theta); lateral: (theta, z) unrolled |
| `hull` | `{ "vertices": [[x,y,z],...], "faces": [[i,j,k],...] }` | `sphere` (single) | (theta, phi) from centroid; value = concavity depth along the ray, always >= 0 |

Deviation channels: `distance` (signed mm, positive outward), `normal_deviation` (degrees),
`occupancy` (point count, saturating). 16-bit PNG, three channels, with `scale_mm` / `offset_mm`
per map for `distance`.

Proxy placements follow the primitive (z = extrusion / axis direction) and are **independent of
the snapshot's `frame`** (section 4.3 stage 1, decision 7.10), which keeps its own axis convention --- a
beam's prism has z along the beam, its `frame` has x along the beam.

---

## Sources

- Regulation (EU) 2024/3110 of 27 November 2024 laying down harmonised rules for the marketing of
  construction products (Construction Products Regulation, recast) ---
  <https://eur-lex.europa.eu/eli/reg/2024/3110/oj/eng> (PDF copy: `reference/pdf/CPR_2024_3110.pdf`). Cited: Arts 3, 14, 15, 18, 21, 22, 26, 75--80; Annexes I, II, IV, V, VII; Recitals 34--36, 91--92.
- Regulation (EU) 2024/1781 (Ecodesign for Sustainable Products, ESPR) --- Arts 9--15, Annex III;
  Arts 12--14 on unique identifiers, DPP registry and web portal, applied to construction products
  via CPR Art 79 --- <https://eur-lex.europa.eu/eli/reg/2024/1781/oj/eng>.
- CEN-CENELEC, *Digital Product Passport, the cornerstone for the implementation of sustainability
  and circularity on the European Single Market* (15 Jul 2026) --- the EN 18216/18219/18220/18221/
  18222/18223/18239/18246 family, JTC 24, request M/604 ---
  <https://www.cencenelec.eu/news-events/news/2026/en-in-the-spotlight/2026-07-15-dpp/>;
  Commission Implementing Decision (EU) 2026/1736 (OJ 15 Jul 2026) citing six of them.
- CIRPASS-2 (Digital Europe Programme, 2024--2027), construction lighthouse pilot led by Cobuilder ---
  <https://cirpass2.eu/>, <https://cobuilder.com/en/digital-product-passport-dpp/eu-funded-project-digital-product-passports/>.
- Directive (EU) 2024/1275 (EPBD recast) --- renovation passports (Annex VIII), digital building
  logbooks, whole-life carbon --- <https://eur-lex.europa.eu/eli/dir/2024/1275/oj/eng>.
- EN 15804:2012+A2:2019 + AC:2021 (DIN EN 15804:2022-03) --- core rules for EPDs of construction products; its 13+6 indicators are
  CPR Annex II. Level(s) framework (EC JRC), indicators 1.2, 2.1, 2.4.
- Regulation (EU) 2023/1542 (batteries) --- the first mandatory DPP (Feb 2027), reference
  implementation only.
- Directive 2008/98/EC (Waste Framework Directive) --- end-of-waste, referenced by CPR Art 3(20)/(25).
- M. Bernhard, *HYBREP: A Hybrid Representation Framework for Computational Design with Reclaimed
  Building Elements*, DBT ETH Zuerich --- `reference/pdf/Bernhard_HYBREP.pdf`.
- NBS Uniclass 2015, Materials table (Ma) v1.1, July 2026 --- <https://uniclass.thenbs.com/taxon/ma>
  (codes checked 2026-09-23).
- Commission Decision 2000/532/EC (List of Waste) as amended by Decision 2014/955/EU, chapter 17;
  verified 2026-09-28 against its verbatim German transposition, Abfallverzeichnis-Verordnung
  (AVV), Anlage --- <https://www.gesetze-im-internet.de/avv/anlage.html>.
- EN 12504-2:2021, *Testing concrete in structures --- Part 2: Non-destructive testing ---
  Determination of rebound number* ---
  <https://standards.iteh.ai/catalog/standards/cen/70c293c6-822f-42bc-8438-3f555fd5709f/en-12504-2-2021>;
  BS EN 12504-2 text (PDF) ---
  <https://eclass.duth.gr/modules/document/file.php/TMB300/BS%20EN%2012504-2%20rebound%20number.pdf>.
  US equivalent ASTM C805.
- EN 12504-1:2019 + AC:2020 (DIN EN 12504-1:2021-02), *Cored specimens --- taking, examining and testing in compression* ---
  <https://standards.iteh.ai/catalog/standards/cen/15314b4e-ac55-43b3-8f57-602c7b877f16/en-12504-1-2019>;
  OENORM EN 12504-1:2019 preview (PDF) ---
  <https://webstore.ansi.org/preview-pages/ON/preview_ONORM+EN+12504-1_2019.pdf>.
  US equivalent ASTM C42/C42M.
- EN 12390-3:2019, *Compressive strength of test specimens* ---
  <https://standards.iteh.ai/catalog/standards/cen/7eb738ef-44af-436c-ab8e-e6561571302c/en-12390-3-2019>;
  machine per EN 12390-4. US equivalent ASTM C39/C39M.
- EN 13791:2019 (DIN EN 13791:2020-02) with the German national annex DIN EN 13791/A20:2022-04, *Assessment of in-situ compressive strength in structures and precast concrete
  components*; BRMCA draft guide to EN 13791 clause 9, assessment using comparative testing (PDF) ---
  <https://brmca.org.uk/documents/01_DRAFT_BRMCA_GUIDE_EN_13791_Clause_9_Assessment_using_comparative_testing_v200123.pdf>.
- W3C/OGC Semantic Sensor Network Ontology (SSN/SOSA: `sosa:Observation`, `sosa:Sampling`,
  `phenomenonTime` / `resultTime`) --- <https://www.w3.org/TR/vocab-ssn/>; K. Janowicz et al.,
  *SOSA: A lightweight ontology for sensors, observations, samples, and actuators* (PDF) ---
  <https://www.maxime-lefrancois.info/docs/Janowicz-JWS-SOSA.pdf>. With W3C PROV-O, the shape of
  the evidence envelope (section 3.3, A.0).
- DGNB, *Building Resource Passport* v1.3 (June 2026): accompanying manual, Excel template and
  examples (`reference/pdf/dgnb-building-resource-passport-*`) --- detachability, material
  separability and material recovery classes (section 2.11).
- DIN SPEC 91484:2023-09 --- recording of reusable building products (pre-demolition audit,
  two-stage preliminary / detailed inspection) ---
  <https://www.dinmedia.de/en/technical-rule/din-spec-91484/371235753>; overview by the
  Bayerische Ingenieurekammer ---
  <https://www.bayika.de/de/aktuelles/meldungen/2023-08-18_DIN-SPEC-91484-Neuer-Standard-zur-erneuten-Verwendung-von-Bauprodukten.php>.
  Cross-checked 2026-10-02 (`SOURCE_CHECK_2026-10-02.md`): its stage 1 / 2 data fields CSC lacks
  are open topic O16. Free download (DIN Media account).
- Also referenced, not separately sourced: IFC 4.3.2 (ISO 16739-1, buildingSMART) element class
  names (section 2.1); UCUM unit codes (section 2.6); ISO 8601 timestamps; ORCID and ROR
  identifiers (section 3.3.1); ISO/IEC 17025 lab accreditation (section 3.3.1); ISO/IEC 15459
  identifiers (section 10.2); Regulation (EU) 2016/679 (GDPR) Arts 6, 17 (sections 3.1.4, 3.3.1,
  10.4); EN 771-4 (AAC units, section 2.10); EN 15978, ISO 22057 (section 10.6); future evidence
  methods EN 12504-4, EN 14630, BS 1881-204, ASTM C876, EN 1542 (section 2.5).
- Source check 2026-10-02 against the full texts in `reference/pdf/` (untracked): CPR, ESPR,
  WFD (2008 text), EPBD, EN 12504-1/-2, prEN 12504-5:2023 (covermeters, draft), EN 12390-3,
  EN 13791 + A20, EN 15804, EN 18219/18220/18221/18222:2026, ISO/IEC 15459-1..6, DIN SPEC 91484.
  Findings and corrections: `docs/adr/SOURCE_CHECK_2026-10-02.md`. Implementing Decision (EU)
  2026/1736 of 14 July 2026 (OJ 15.7.2026, in force that day) read in full: it cites EN 18216, 18219, 18220,
  18221, 18222, 18223 (presumption of conformity with ESPR Arts 10--11); EN 18239 and EN 18246
  not yet cited.
