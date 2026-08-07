# Fixture schema

Each `*.json` file in this directory is one golden base configuration. The
fixture runner (`tests/fixtures/runner.test.ts`) loads every non-stub
fixture, runs it through `compose()` + `simulate()`, and checks the result
against `observed` within `tolerance` — this is the sim's only correctness
check (§11), so don't treat these as optional.

```jsonc
{
  "id": "unique-fixture-id",
  "description": "What this base models and why it's interesting",
  // Where `observed` came from — see "Expectation sources" below.
  "expectationSource": "priority-order",
  // true until `observed` is filled in. Stub fixtures still run through
  // compose()+simulate() as a smoke test (catches schema/reference errors)
  // but skip the tolerance assertions.
  "stub": false,
  "base": {
    "id": "same as fixture id",
    "name": "display name",
    "roster": [
      {
        "id": "unique-per-base instance id",
        "speciesId": "must match an id in data/pals.json",
        "overrides": { "Handiwork": 6 },
        "fixedAssignment": { "stationInstanceId": "...", "job": "Handiwork" },
        "permissions": { "Cooling": false }
      }
    ],
    "structures": [
      { "id": "unique-per-base instance id", "structureId": "must match an id in data/structures.json" }
    ],
    "worldSettings": { "globalEfficiency": 0.75 }
  },
  "durationSeconds": 600,
  "observed": {
    "stations": [
      {
        "stationInstanceId": "must match a structures[].id above",
        "throughputRatio": 0.0,
        "throughputTolerance": 0.1,
        "longestDarkRunSeconds": 0,
        "darkRunToleranceSeconds": 30,
        // Optional and exact (no tolerance). The most Pals the station ever
        // held at once. Assert this when what you're pinning down is how many
        // seats a station really has — throughput and dark time can't see it,
        // because each is measured against the station's own achievable bar,
        // so a station wrongly modeled with twice its real capacity still
        // reads 100% and never goes dark.
        "peakOccupancy": 1
      }
    ]
  }
}
```

## Expectation sources

**`priority-order`** — the values are the unambiguous consequence of the
published task priority table, for a configuration deliberately built to have
exactly one possible outcome: one Pal, one station per job, no ties for the
distance tiebreak to resolve. These catch a wrong priority number, a broken
context mapping, or a fixed assignment that fails to short-circuit. What they
can't catch is a wrong *rate* — they pin down who works where, and slot
capacity, not how fast the queue actually drains.

**`gameplay`** — someone loaded the base in-game and watched it for
`durationSeconds`. These are the ones that validate the throughput model
itself. Prefer these; they're strictly stronger.

The current fixtures are all `priority-order`. Converting one to `gameplay`
is the highest-value contribution to this project.

## Adding a gameplay fixture

1. Load the base in-game exactly as described in `base.structures` /
   `base.roster` (same species, same permanent levels, same fixed
   assignments).
2. Watch it for `durationSeconds` (600s = 10 minutes is the default).
3. For each station, estimate `throughputRatio` (roughly: did it produce
   close to what a well-suited Pal running the whole time would produce?)
   and `longestDarkRunSeconds` (longest stretch it sat with nobody on it).
4. Set `expectationSource: "gameplay"` and `stub: false`.

Tolerances exist because this is an approximation (§10) — pick numbers wide
enough that they wouldn't flag a correct sim as wrong, not numbers that
happen to make today's output pass.

## Checking that a fixture actually bites

A fixture that passes proves nothing until you've seen it fail. Mutate the
thing it claims to test — flip a priority number in
`data/priority_order.json`, say — and confirm the fixture goes red before
restoring. If it stays green, it isn't testing what its description claims.
