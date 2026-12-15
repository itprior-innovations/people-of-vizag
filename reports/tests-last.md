# Last test run

- when: 2026-12-15T12:32:30.160Z
- build: `86c1a61-dirty`
- runner: `npx vitest run` (npm test)
- result: **FAIL**
- files: unknown
- tests: unknown

No failures.

## What this suite covers

- the arrival rules: exact stand points, the clearance floor, no nudging off a wall, the sight line
- the frontage geometry: distance to a plot's footprint in its own frame, including rotation
- the stands record: finite coordinates, provenance (rule, distance, build) on every generated stand,
  a readable reason for every row refused for want of one
- the venue records: a record line on every row, a source or a stated reason there is none, a stated
  reason wherever a record refuses its marker, no invented coordinate
- the places list against the records: no row under a name the records decided was wrong
