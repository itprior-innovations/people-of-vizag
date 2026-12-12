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

const LANE = 7.2
const MEDIAN = 1.6
const FOOTPATH = 3.4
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
for (const ds of [0, -4, 4, -8, 8, -12, 12, -16, 16]) {
  for (const off of [0, -0.5, 0.5]) {
    const [cx, cz] = at(p.s + ds, side * (BAND + off))
    cands.push([Number(cx.toFixed(1)), Number(cz.toFixed(1))])
  }
}
console.log(JSON.stringify({ name, place: [x, z], chainage: Number(p.s.toFixed(1)), side, cands }))
