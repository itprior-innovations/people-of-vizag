#!/usr/bin/env node
// Every Places row must have a decision: either an authored stand point, or an authored reason it
// cannot be reached. A row with neither is how a bank ended up on a plaza a hundred metres from its
// door and a restaurant in the Bay of Bengal: the row existed, the place did not, and nothing said so.
//
// This runs before the build. It fails, naming every undecided row, so a new name in the researched
// list cannot reach a visitor until somebody has decided where to stand for it.
import { readFileSync } from 'node:fs'

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'))
const places = read('../src/game/districts/osmkit/places.json')
const landmarks = read('../src/game/districts/osmkit/landmarks.json')
const stands = read('../src/game/districts/osmkit/stands.json')

const key = (v) => v.toLowerCase().replace(/[^a-z0-9]+/g, '')

// A floor on how many places are actually reachable, not just decided. Every row having a stand or a
// reason is not the same as the places being on the map: on 12 Dec a footprint measurement change
// re-flowed the row and the Places panel went from 15 ON THE MAP to 1 while the geometry looked
// identical from every camera I tried. A number that can collapse unseen needs an assertion, so this
// fails if the reachable count falls below the recorded floor. Raise the floor when the count goes
// up; never lower it to make a build pass.
// 14 Dec 2026: 18 -> 17. This is the one case the rule above does not cover, and it is worth saying
// why rather than quietly editing the number. Matsyadarshini, the aquarium on Beach Road, was removed
// from the district because the building has been demolished: leaving a demolished building standing
// with a Telugu board and a write-up row is the one error a Vizag resident catches instantly. Its
// stand went with it, so the reachable count legitimately fell by one. Nothing re-flowed and nothing
// became unreachable; one place stopped existing. The floor is lowered to 17 to record that, and it
// must not be lowered again for any other reason.
// 14 Dec 2026, second change of the day: 17 -> 16. The signage table found two Places rows carrying
// one Overture record ("HDFC Bank Beach Road" and "HDFC Bank RK Beach"), so the panel now carries one
// of them and a duplicate row with a stand went with it. A row stopped existing; no place did. That is
// the same shape as the Matsyadarshini change above and it is the only other case this file allows:
// the count fell because the list got shorter by a duplicate, not because something became
// unreachable. It must not be lowered a third time today for any other reason.
const FLOOR = { rkbeach: 16, recorded: '2026-12-14', runtimeOnMap: 15 }

// HOW TO TAKE THE RUNTIME COUNT (settled-read rule, recorded 12 Dec 2026):
// The Places panel is blank for the first three or four reads after load, then holds its number.
// On 12 Dec a single read at 8 s showed "1 ON THE MAP" on a build that settles at 15, and a correct
// measurement fix was reverted on that false signal. So a count is only a measurement once it has
// been IDENTICAL ACROSS FOUR CONSECUTIVE READS at about 1.5 s apart. A blank read is not a zero.
// Any count reported to anyone - to the user, to the regression sweep, in a commit message - has to
// say which method produced it.
const unreachable = stands._unreachable ?? {}
const districts = Object.keys(stands).filter((d) => !d.startsWith('_'))
let rows = 0
const missing = []
for (const district of districts) {
  const names = [...(places[district] ?? []).map((p) => p.n), ...(landmarks[district] ?? [])]
  for (const name of names) {
    rows++
    const s = stands[district]?.[key(name)]
    const why = unreachable[district]?.[name]
    if (s && Number.isFinite(s.x) && Number.isFinite(s.z)) continue
    if (typeof why === 'string' && why.trim()) continue
    missing.push(`${district}  ${name}`)
  }
}
let reachable = 0
const short = []
for (const district of districts) {
  let n = 0
  for (const name of [...(places[district] ?? []).map((p) => p.n), ...(landmarks[district] ?? [])]) {
    const s = stands[district]?.[key(name)]
    if (s && Number.isFinite(s.x) && Number.isFinite(s.z)) n++
  }
  reachable += n
  const floor = FLOOR[district]
  if (typeof floor === 'number' && n < floor) short.push(`${district}: ${n} reachable, floor ${floor}`)
}

if (missing.length) {
  console.error(`check-stands: ${missing.length} of ${rows} Places rows have no stand point and no reason:`)
  for (const m of missing) console.error('  ' + m)
  console.error('Add a stand point to src/game/districts/osmkit/stands.json, or an entry in its _unreachable map saying why.')
  process.exit(1)
}
if (short.length) {
  console.error(`check-stands: reachable places dropped below the recorded floor (${FLOOR.recorded}):`)
  for (const m of short) console.error('  ' + m)
  console.error('Something changed where a place stands, or how many places there are. Find out which before shipping.')
  process.exit(1)
}
console.log(`check-stands: ${rows} rows in ${districts.length} district(s), every one decided; ${reachable} reachable (floor ${Object.values(FLOOR).filter((v) => typeof v === 'number').join(', ')})`)
