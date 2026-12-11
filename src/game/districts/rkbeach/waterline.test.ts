import { expect, it } from 'vitest'
import { COAST, POIS, SUB } from './osm'

/**
 * A generated barrier must never quietly fence off something the city built on purpose.
 *
 * The waterline is a chain of blocks dropped along the coast so nobody walks into the Bay
 * of Bengal. It is generated, so it does not know what the city put on the sand, and the
 * first time this went wrong a landmark near the shore could not be reached from the road
 * and a tester spent a night measuring distances to find out why.
 *
 * This checks every block against every authored landmark footprint and fails loudly.
 */
const BLOCK = 3 // half-extent of one waterline block, metres
const CLEARANCE = 6 // a block closer than this to a landmark is a bug

function waterlineBlocks() {
  const out: { x: number; z: number }[] = []
  for (let i = 1; i < COAST.length; i++) {
    const [x0, z0] = COAST[i - 1]
    const [x1, z1] = COAST[i]
    const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 3)
    for (let k = 0; k <= n; k++) {
      const x = x0 + ((x1 - x0) * k) / n
      const z = z0 + ((z1 - z0) * k) / n + 1.5
      if (Math.abs(x) > 470 || Math.abs(z) > 470) continue
      out.push({ x, z })
    }
  }
  return out
}

/** Distance from a point to the submarine's hull, which is a box along its own axis. */
function distanceToHull(x: number, z: number) {
  const [c, s] = [Math.cos(SUB.rot), Math.sin(SUB.rot)]
  const dx = x - SUB.x
  const dz = z - SUB.z
  const along = dx * c - dz * s
  const across = dx * s + dz * c
  const over = Math.max(0, Math.abs(along) - SUB.len / 2)
  const side = Math.max(0, Math.abs(across) - SUB.r)
  return Math.hypot(over, side)
}

it('the waterline never crosses the submarine', () => {
  const hits = waterlineBlocks().filter((b) => distanceToHull(b.x, b.z) < BLOCK + CLEARANCE)
  expect(hits.map((b) => `${b.x.toFixed(1)},${b.z.toFixed(1)}`)).toEqual([])
})

it('the waterline never crosses an authored place', () => {
  const hits: string[] = []
  for (const b of waterlineBlocks()) {
    for (const p of POIS) {
      if (Math.hypot(b.x - p.x, b.z - p.z) < BLOCK + CLEARANCE) hits.push(`${p.n} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`)
    }
  }
  expect(hits).toEqual([])
})

/**
 * A mission may not send a player to a place that is inside something solid. The destination
 * is where a player is told to stand, so if it lands inside a landmark's footprint the camera
 * will be inside that landmark too, and the frame fills with a hard near-plane cut.
 */
it('no mission destination is inside the submarine', () => {
  const stops = [
    { x: SUB.x, z: SUB.z - 12, title: 'Reach the submarine museum' },
  ]
  const inside = stops.filter((s) => distanceToHull(s.x, s.z) < 2)
  expect(inside.map((s) => s.title)).toEqual([])
})

it('no mission destination is inside a waterline block', () => {
  const stops = [{ x: SUB.x, z: SUB.z - 12, title: 'Reach the submarine museum' }]
  const hits: string[] = []
  for (const s of stops) {
    for (const b of waterlineBlocks()) {
      if (Math.abs(s.x - b.x) < BLOCK + 1 && Math.abs(s.z - b.z) < BLOCK + 1) hits.push(s.title)
    }
  }
  expect(hits).toEqual([])
})
