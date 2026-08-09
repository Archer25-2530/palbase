# PalBase — project rules

## Deploy is manual — closeout must confirm it

Auto-deploy on push is **not** wired up (see README.md § Deploy). Pushing to
`main` only runs CI (lint/data/tests/build) — it does not ship anything.
The live site only updates when `npm run deploy` is run from a working copy.

As part of any session closeout (or whenever the user says changes are
"done"), do not just commit/push and stop. Confirm explicitly with the user
whether the changes should go live, and if so, run `npm run deploy`. Do not
run it silently/automatically without checking first — deploys should be a
deliberate step, not an assumed one.
