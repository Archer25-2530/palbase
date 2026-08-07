# Data provenance

Every table in this directory carries its own `meta` block (`buildString`,
`source`, `retrieved`, `confidence`, `notes`). This file is the human-readable
summary — the in-app methodology drawer renders directly from the `meta`
blocks, so keep both in sync.

Palworld and all Pal/item/structure names are the property of Pocketpair,
Inc. This project is an unofficial fan tool; see the repo root `README.md`
and `LICENSE` for the non-affiliation notice.

## Tables

| Table | File | Source | Retrieved | Confidence |
|---|---|---|---|---|
| Pals + suitability | `pals.json` | [`MagitekZed/palworld-helper`](https://github.com/MagitekZed/palworld-helper) `data/pals_work_suitability.json` + `data/pals_partner_skills.json` (298 pals, paldb.cc-derived) | 2026-07-27 | Good |
| Structures | `structures.json` | paldb.cc per-structure pages, scraped by `scripts/scrape-structures.py` | 2026-08-06 | Good — every row re-scraped and checked field by field; the two remaining inferences are called out in `meta.notes` |
| Priority order | `priority_order.json` | Hand-entered from PalSphere's published `UPalGameSetting.WorkTypeAssignPriorityOrder` extract | 2026-07-19 | Unverified independently against pak data |
| Levers (aura carriers, leaders, pair combos) | `levers.json` | PalMods work-suitability guide + community-verified pair combos | 2026-07-19 | Good, except the Woolipop hunger-debuff magnitude, which is an unsourced placeholder |

Raw upstream files are kept under `data/raw/` for reproducibility. `pals.json`
is generated from them by `scripts/normalize-pals.mjs` — re-run that script
after refreshing the raw snapshot, don't hand-edit `pals.json`.

## Reading a `structures.json` row

Three fields decide whether a station is modeled correctly, and each has been
got wrong at least once. `scripts/scrape-structures.py` prints all three.

**`requiredJobs` + `jobRequirementMode`.** The list alone is ambiguous and
guessing its meaning is a shipped-bug generator. `"all"` means the jobs are
concurrent tasks, each with its own pool of `slots` — plantations are the
real case, needing Planting *and* Watering *and* Gathering. `"any"` means the
jobs are alternatives for one shared pool: the Ancient Material Synthesizer
(TypeUIDisplay `Deforest_Mining`) seats a single Pal working *either*
Lumbering *or* Mining. Read as `"all"` it seated two Pals and produced double
its real output. Any row with more than one required job must state which it
is; `scripts/validate-data.mjs` fails the build if it doesn't.

**`minimumSuitability`.** Comes from the page's `RequiredSuitability` block —
an icon plus a minimum level per required job. This block, *not* the
work-suitability rows higher up the page, is the authoritative operating
requirement, and reading the wrong one is what hid the Ancient stations'
requirements through two separate passes. The engine treats a floor as a hard
gate: a Pal below it can't be assigned by the priority order *or* by a fixed
assignment. Not a display hint.

Level floors are an **Ancient-tier mechanic only**. Every other structure
publishes a floor of exactly 1, including the high-tier ones where an extra
gate looks plausible (Gigantic Furnace, Production Assembly Line II, Ore
Mining Site II, Large-Scale Stone Oven, Electric Medicine Workbench). The
three that bite:

| Station | Requirement |
|---|---|
| Ancient Furnace | Kindling **6** + Cooling **6** — fire melts, ice solidifies |
| Ancient Workbench | Handiwork **6** + Medicine Production **6** |
| Ancient Power Generator | Generating Electricity **6** + Watering (any level) — the second Pal keeps it from overheating |

Each is two seats, one Pal per suitability. Note the Ancient Power
Generator's Watering requirement appears only in the page prose, never in the
`RequiredSuitability` block — a block-only scrape misses it.

**Both seats of a dual-requirement station compete at the same priority row.**
Work a station *asks for* sits in that station's bucket whatever suitability
backs it — a bench asking for Handiwork, a cooking pot asking for Kindling
and an Ancient Furnace asking for Cooling are all the same kind of thing.
The rows named after a bare job (Cooling 19, Watering 12) are for the
**ambient** version of that job: cooling a Cooler Box or a Refrigerator,
watering loose crops. So the Ancient Furnace's ice seat competes at
Refinement (8) alongside its fire seat, not at Cooling (19); the Ancient
Power Generator's water seat competes at Electricity (6); the Ancient
Workbench's medicine seat competes at Handiwork (13), which means a Medicine
Production Pal will prefer a dedicated Medicine Workbench (12) over it. The
mapping lives in `src/sim/context.ts` and is guarded by
`tests/fixtures/fixture-10-station-request-outranks-ambient.json`.

**`slots` / `slotsSourced`.** `slots` comes from Worker Max where the page
publishes one. Where it doesn't, `slotsSourced: false` marks the number as an
assumption and the structure drawer renders it with a `?`. One exception: the
Synthesizer's `slots: 1` has no Worker Max behind it but is still sourced,
from the page text "only one Pal can be assigned".

One operating requirement remains an **inference**. The Ancient Material
Synthesizer is the only Ancient station with no `RequiredSuitability` block
and no suitability named in its prose, so its Lumbering/Mining reading is
still taken from `TypeUIDisplay: Deforest_Mining` — independently confirmed
in-game by the project owner, but with no known level floor. Treat "no floor"
there as unverified rather than established.

`TypeUIDisplay` names a station's **priority grouping, not its full
requirement.** Trusting it as the requirement is what produced the claim that
the build brief's §4.6 was wrong about the Ancient Furnace and Ancient
Workbench. §4.6 was right. Use the `RequiredSuitability` block.

## Coverage is hand-maintained, and that is the weak spot

`scrape-structures.py` fetches a hard-coded `NAMES` list. It re-verifies the
rows it's asked for and is silent about the ones it isn't, so three passes of
field-by-field checking still shipped a table with five of the seven
plantations missing — Berry and Wheat were listed, Tomato, Lettuce, Potato,
Carrot and Onion were never requested. **A row that agrees with the source is
not evidence the table is complete.** When adding a structure family, probe
for siblings by name (a 404 from paldb.cc is a clean negative) before assuming
the list is whole.

## Known deviations from the build brief

- The brief spells one pair-combo Pal "Jelliet"; the confirmed paldex entry
  is **Jelliette**. Corrected in `levers.json`.
- `priority_order.json` states explicitly, in its own `meta.notes`, which
  job↔context mappings are extracted fact vs. inferred assumption (Refinement/
  Cooking/Production → Handiwork; Harvest → Gathering, not Farming, since
  Farming only governs Ranch output per the brief's §4.7).

## Curve fit for work-value scaling (§4.5)

Only two anchor points per job group are publicly confirmed (level 5 and
level 10). The interpolation method used by the sim to fill in levels 1–9
lives in `src/sim/workValue.ts`, not in this data directory, and is labeled
as an approximation in the UI per the brief's honesty rules (§10).

## Future upgrade path

`PalworldDataTools/PalworldDataExtractor` can export DataTables directly from
game paks if a regenerated `.usmap` becomes available. If first-party
extraction lands, `scripts/normalize-pals.mjs` (and a parallel script for
structures) should be the only things that change — the output shape in
`src/sim/types.ts` stays put.

## Oil Extraction

`Job` in `src/sim/types.ts` reserves a value for Oil Extraction but no table
in this directory populates it — every Pal sits at level 0 and there's no
aura carrier or handbook for it in 1.0 (§4.1). It exists for forward-compat
only and must never surface in the UI.
