#!/usr/bin/env node
// Every Places row must have a decision: either an authored stand point, or an authored reason it
// cannot be reached. A row with neither is how a bank ended up on a plaza a hundred metres from its
// door and a restaurant in the Bay of Bengal: the row existed, the place did not, and nothing said so.
//
// This runs before the build, and it reports two numbers side by side because they are not the same
// number and reading one as the other is how this check lied for a week:
//
//   distinct stand points   what a visitor can actually walk to. This is the floor.
//   listed names            rows with a stand. Always >= the points, because one building can hold
//                           several names.
//
// On 14 Dec 2026 the floor was a row count of 17. Folding a duplicate Places row (two HDFC rows, one
// stand point between them) took it to 16 and the check failed, which was the check telling the truth
// for the first time: there were 16 rows at 10 points. Seven of those rows are venues inside the
// Novotel, which correctly share one point. Any future walkable number quoted from before that date
// was a row count and overstated the places by at least six.
//
// Sharing a stand point is allowed only when every name at that point is annotated as being inside the
// same building (`inside` in places.json). Two unrelated places landing on one point by accident is
// exactly the fault that hid here, and nothing else notices it.
import { readFileSync } from 'node:fs'

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'))
const places = read('../src/game/districts/osmkit/places.json')
const landmarks = read('../src/game/districts/osmkit/landmarks.json')
const stands = read('../src/game/districts/osmkit/stands.json')

// Distinct stand points a visitor can walk to, per district. Raise it when the number goes up; a
// change that lowers it needs a reason recorded here, because a place somebody could reach yesterday
// and cannot reach today is a regression, not a tidy-up.
const FLOOR = { rkbeach: 10, recorded: '2026-12-14', listedNames: 16 }

const key = (v) => v.toLowerCase().replace(/[^a-z0-9]+/g, '')
const unreachable = stands._unreachable ?? {}
const districts = Object.keys(stands).filter((d) => !d.startsWith('_'))

const missing = []
const shared = []
const perDistrict = {}
let listed = 0
for (const district of districts) {
  const names = [...(places[district] ?? []).map((p) => ({ n: p.n, inside: p.inside })), ...(landmarks[district] ?? []).map((n) => ({ n, inside: undefined }))]
  const points = new Map()
  for (const { n, inside } of names) {
    const s = stands[district]?.[key(n)]
    const why = (unreachable[district] ?? {})[n]
    if (s && Number.isFinite(s.x) && Number.isFinite(s.z)) {
      listed++
      const k = `${s.x.toFixed(1)},${s.z.toFixed(1)}`
      if (!points.has(k)) points.set(k, new Map())
      // One place can be named in two files: a landmarks entry and a Places row for the same name.
      // Counting that twice made the sharing rule fire on six single places, which is a rule refusing
      // an ordinary case. Keyed by the normalised name, the rule still fires on two DIFFERENT names
      // sharing a doorway, which is the fault it exists for.
      const g = points.get(k)
      if (!g.has(key(n))) g.set(key(n), { n, inside })
      continue
    }
    if (typeof why === 'string' && why.trim()) continue
    missing.push(`${district}  ${n}`)
  }
  perDistrict[district] = { points: points.size, names: [...points.values()].reduce((a, v) => a + v.size, 0) }
  for (const [k, group] of points) {
    if (group.size < 2) continue
    const vals = [...group.values()]
    const inside = new Set(vals.map((g) => g.inside ?? ''))
    if (inside.size === 1 && [...inside][0]) continue
    shared.push(`${district}  ${k}  ${vals.map((g) => g.n).join(' | ')}`)
  }
}

let failed = false
if (missing.length) {
  console.error('check-walkable-places: rows with no decision:')
  for (const m of missing) console.error('  ' + m)
  failed = true
}
if (shared.length) {
  console.error('check-walkable-places: a stand point is shared by names that are not annotated as being in the same building:')
  for (const s of shared) console.error('  ' + s)
  failed = true
}
for (const [district, n] of Object.entries(perDistrict)) {
  const floor = FLOOR[district]
  if (typeof floor === 'number' && n.points < floor) {
    console.error(`check-walkable-places: reachable places fell below the recorded floor (${FLOOR.recorded}):`)
    console.error(`  ${district}: ${n.points} distinct stand points (${n.names} listed names), floor ${floor}`)
    failed = true
  }
}
if (failed) process.exit(1)
for (const [district, n] of Object.entries(perDistrict)) {
  console.log(`check-walkable-places: ${district}: ${n.points} distinct stand points a visitor can walk to, ${n.names} listed names (floor ${FLOOR[district]})`)
}
