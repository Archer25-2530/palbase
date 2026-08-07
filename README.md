# PalBase

**Live at [palbase.archer25.com](https://palbase.archer25.com)**

A base optimization tool for **Palworld 1.0**. You describe your base
(structures + roster), and PalBase simulates the game's fixed work-assignment
priority order to predict which stations get worked and which sit idle —
then tells you how to fix it.

**This is not a Pal dex.** Several sites already publish work-suitability
lookup tables. None of them model *task contention*: the fact that a Pal
with Electricity 5 and Handiwork 4 will abandon your workbench because
Electricity outranks Handiwork in the game's global priority order, no
matter how you'd rather it behave. The simulator is the entire value here;
everything else is presentation.

## Non-affiliation

PalBase is an unofficial, non-commercial fan project. It is not affiliated
with, endorsed by, or sponsored by Pocketpair, Inc. Palworld and all related
assets are property of Pocketpair, Inc. Game data used here is sourced from
public fan-run databases — see [`data/README.md`](./data/README.md) for
provenance and retrieval dates.

## Stack

Static, entirely client-side: Vite + TypeScript + React + Tailwind. No
server, no database, no accounts. The working base is held in memory and
`localStorage`; sharing happens via a URL-encoded config. The simulation
engine (`/src/sim`) is pure and headless — it takes a `BaseState` and
returns a `SimResult`, with no DOM or React dependency, so it can run in
the fixture-based CI suite (`/tests/fixtures`).

## Repo layout

```
/data                versioned game data JSON + README.md (provenance)
/scripts             extract → normalize → validate pipeline
/src
  /sim               pure engine. no imports from /views or /components
  /views             the five loop views
  /components        shared UI
  /reference         drawer content
/tests
  /fixtures          golden base configs + observed outcomes
```

## Development

```
npm install
npm run dev
```

`npm run build` gates on `data:validate` and the fixture/unit test suite
before compiling — a failing test blocks the build, not just CI (§11). Data
tables can be re-normalized from the raw upstream extract with
`npm run data:normalize`, then re-checked with `npm run data:validate`.

## Deploy

Static site on Cloudflare Workers with static assets (not Pages —
Cloudflare's current guidance is to build new static sites on Workers with an
`assets` binding). `wrangler.jsonc` sets
`not_found_handling: "single-page-application"` for client-side routing and
binds the custom domain `palbase.archer25.com`.

```
npm run deploy      # build (gated on lint/data/tests) then wrangler deploy
```

`dist/` is gitignored; never commit build output.

**Auto-deploy on push is not wired up yet.** CI runs lint, data validation,
tests, and the build on every push, but it does not deploy — that last step
needs credentials, via either:

- **Workers Builds** — connect this repo under Workers & Pages → the
  `palbase` Worker → Settings → Builds. Requires authorizing the Cloudflare
  GitHub App, which is an interactive one-time step.
- **GitHub Actions** — create a Cloudflare API token with Workers Scripts
  Edit, store it as the `CLOUDFLARE_API_TOKEN` repo secret, and add a deploy
  job using `cloudflare/wrangler-action`.

Until one of those is set up, `npm run deploy` from a working copy is the
release path.

## The five views

All five are pure projections of a single `SimResult` — no view computes its
own numbers, so two screens can't quietly disagree.

1. **Station heat map** (home) — which stations are at capacity, partial,
   staffed by the wrong Pal, or flat abandoned. The cell metric is realized
   ÷ achievable throughput, so a bench staffed 100% of the time by a weak
   crafter reads as "wrong Pal", not green. Achievable is the best *eligible*
   Pal in the roster at full slot capacity, measured with the same buffs the
   realized work gets — a base-wide debuff or pair combo applies to the ideal
   staffing too, so it cancels and the ratio stays a statement about staffing
   rather than about the roster's mood.
2. **Contention graph** — directed station→station poaching, split by cause:
   `poached` (priority order sent the worker elsewhere), `shared-pool` (same
   job, not enough bodies), `abandoned-mid-run`.
3. **Pal capability matrix** — every Pal against all 12 jobs, showing which
   assignment each one actually wins, plus aura sources.
4. **Job ledger** — demand from structures vs. effective supply after auras.
   This is what answers "is Cooling covered at all".
5. **Fix queue** — ranked remediations (fixed assignments, Monitoring Stand
   revocations, aura carriers, roster gaps). Applying one re-runs the sim.

Reference material ships as drawers reachable from inside the loop —
priority order, scaling curves, job leaders, structure index, upgrade levers,
and methodology — rather than as separate routed pages.

## Status

M0–M4 are implemented: data layer, headless sim engine, all five views,
reference drawers, URL share links, and the honesty-rule presentation
(normalized cycle axis, visible global-efficiency control, interpolation
marks, per-table provenance, build string in the footer).

**Validation fixtures** live in `/tests/fixtures` and run in CI on every
push. Each one is built around a configuration with exactly one possible
outcome under the published priority order — one Pal, one station per job —
so it pins down who works where and at what slot capacity. They're verified
to actually bite: flipping a priority number in `data/priority_order.json`
turns them red.

What they don't yet cover is the *rate* model — how fast a queue drains,
which depends on the interpolated work-value curves. That needs fixtures
taken from real gameplay; see `tests/fixtures/SCHEMA.md` for how to add one.
