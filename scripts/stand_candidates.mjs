#!/usr/bin/env node
// Stand candidates for a named place, taken from the street's own geometry rather than a fixed
// offset. For each name it projects the place onto the road, then walks the footpath band either
// side of that projection and emits candidate points. The app then decides which candidate a body
// can actually stand on with the place in sight (?standprobe=1), and the winner goes into
// osmkit/stands.json. Nothing here decides a stand: it only says where to look, which is why it can
// be generated from data without inventing a position.
//
// Usage: node scripts/stand_candidates.mjs "INS Kursura Submarine Museum" 664 -396
// Prints JSON: { name, cands: [[x, z], ...] }
import { readFileSync } from 'node:fs'

// Where these three come from, stated rather than implied, because a derivation that is really a
// choice is the fault this whole week has been about:
//   lanes: OSM MEASURED - the Beach Road ways carry lanes=2 and oneway=yes.
//   lane width: ASSUMED - OSM carries no width tag on any Beach Road way (checked the extract).
//   median: ASSUMED - a build constant, not surveyed.
//   footpath: ASSUMED - a build constant, not surveyed.
// So the band centre below is a SEARCH HINT from the build frame, not a survey of the street. It is
// allowed to be the best available number; it is not allowed to call itself measured. What decides a
// stand is the app's own paving test against real geometry, and that is why this only proposes.
const LANE = 7.2
const MEDIAN = 1.6
const FOOTPATH = 3.4
const BASIS = {
  measured: ['lanes=2 and oneway=yes on the Beach Road ways (OSM)'],
  assumed: ['lane width 7.2 m (no width tag in OSM)', 'median 1.6 m (build constant)', 'footpath 3.4 m (build constant)'],
}
// Footpath centres either side of the centreline: half median + one lane + half a footpath.
const BAND = MEDIAN / 2 + LANE + FOOTPATH / 2

const data = JSON.parse(readFileSync(new URL('../src/game/districts/rkbeach/frontage.json', import.meta.url), 'utf8'))
const road = data.road

/** Nearest point on the road to (x,z): distance, chainage, tangent. */
function project(x, z) {
  let best = { d: Infinity, s: 0, tx: 1, tz: 0 }
  let acc = 0
  for (let i = 1; i < road.length; i++) {
    const [x0, z0] = road[i - 1]
    const [x1, z1] = road[i]
    const dx = x1 - x0
    const dz = z1 - z0
    const L = Math.hypot(dx, dz) || 1
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (L * L)))
    const px = x0 + dx * t
    const pz = z0 + dz * t
    const d = Math.hypot(x - px, z - pz)
    if (d < best.d) best = { d, s: acc + t * L, tx: dx / L, tz: dz / L }
    acc += L
  }
  return best
}

/** Point at chainage s, offset `off` metres to the right of the direction of travel. */
function at(s, off) {
  let acc = 0
  for (let i = 1; i < road.length; i++) {
    const [x0, z0] = road[i - 1]
    const [x1, z1] = road[i]
    const L = Math.hypot(x1 - x0, z1 - z0) || 1
    if (acc + L >= s) {
      const t = (s - acc) / L
      const tx = (x1 - x0) / L
      const tz = (z1 - z0) / L
      const px = x0 + (x1 - x0) * t
      const pz = z0 + (z1 - z0) * t
      // right-hand normal of the tangent
      return [px + -tz * off, pz + tx * off]
    }
    acc += L
  }
  return [road[road.length - 1][0], road[road.length - 1][1]]
}

const [name, xs, zs] = process.argv.slice(2)
const x = Number(xs)
const z = Number(zs)
if (!name || !Number.isFinite(x) || !Number.isFinite(z)) {
  console.error('usage: node scripts/stand_candidates.mjs "Place name" x z')
  process.exit(2)
}
const p = project(x, z)
// Which side of the road the place is on: the sign of the cross product with the tangent.
const side = Math.sign((x - at(p.s, 0)[0]) * -p.tz + (z - at(p.s, 0)[1]) * p.tx) || 1
const cands = []
// Along the footpath at the place's own chainage, then in 4 m steps out to 16 m either way, on the
// band centre and half a metre either side of it. The app tests each; this only proposes.
// Both sides of the road, and a range of distances from the centreline rather than the single band
// hint. One band is not a search: at 9.7 m the points fell inside the building line on this district's
// own geometry, so every candidate on the place's side was inside a wall and the only winners were on
// the far footpath, 41 and 55 m from the sign. The app's own tests decide which of these a body can
// stand on and see the place from; this only says where to look.
const DEPTHS = [4.5, 5.5, 6.5, 7.5, 8.5, 9.5, 10.5, 12, 14]
for (const s2 of [side, -side]) {
  for (const ds of [0, -4, 4, -8, 8, -12, 12, -16, 16]) {
    for (const d of DEPTHS) {
      const [cx, cz] = at(p.s + ds, s2 * d)
      const c = [Number(cx.toFixed(1)), Number(cz.toFixed(1))]
      if (!cands.some((k) => k[0] === c[0] && k[1] === c[1])) cands.push(c)
    }
  }
}
console.log(
  JSON.stringify({ name, place: [x, z], chainage: Number(p.s.toFixed(1)), side, band_hint_m: BAND, basis: BASIS, cands }),
)
