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
if (missing.length) {
  console.error(`check-stands: ${missing.length} of ${rows} Places rows have no stand point and no reason:`)
  for (const m of missing) console.error('  ' + m)
  console.error('Add a stand point to src/game/districts/osmkit/stands.json, or an entry in its _unreachable map saying why.')
  process.exit(1)
}
console.log(`check-stands: ${rows} rows in ${districts.length} district(s), every one decided`)
