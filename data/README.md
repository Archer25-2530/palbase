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
| Structures | `structures.json` | paldb.cc / palworldbestpals.com structure pages | 2026-07-19 | Medium — operating requirements are inconsistently documented across sources; expect hand-correction as fixtures reveal mismatches |
| Priority order | `priority_order.json` | Hand-entered from PalSphere's published `UPalGameSetting.WorkTypeAssignPriorityOrder` extract | 2026-07-19 | Unverified independently against pak data |
| Levers (aura carriers, leaders, pair combos) | `levers.json` | PalMods work-suitability guide + community-verified pair combos | 2026-07-19 | Good, except the Woolipop hunger-debuff magnitude, which is an unsourced placeholder |

Raw upstream files are kept under `data/raw/` for reproducibility. `pals.json`
is generated from them by `scripts/normalize-pals.mjs` — re-run that script
after refreshing the raw snapshot, don't hand-edit `pals.json`.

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
