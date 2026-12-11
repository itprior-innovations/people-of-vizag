import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { frameOffset } from './businesses'

/**
 * The shop data and the street it is drawn on measure from different origins.
 *
 * The corridor dataset measures metres from the whole-city frame (83.2 E, 17.7 N); the RK Beach
 * district measures from its own origin, 17.7135 N 83.3235 E, inside that frame. A row that keeps
 * its own coordinates is 13 km off the map: no tap finds the shop and no prompt names it, while a
 * shop that does have a phone number gets told it has none.
 *
 * The loader projects the row once, from constants. This test holds those constants to the shipped
 * data, so a regenerated dataset in another frame fails here instead of failing in someone's hand.
 */

const read = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'))

const rowsOf = () => {
  const raw = read('../../public/businesses.json')
  return (Array.isArray(raw) ? raw : raw.rows) as { name: string; x: number; z: number }[]
}

const boardsOf = () => {
  const f = read('./districts/rkbeach/frontage.json') as {
    real: { n?: string | null; x: number; z: number }[]
    pois: { n?: string | null; x: number; z: number }[]
  }
  return [...f.real, ...f.pois].filter((p) => !!p.n).map((p) => ({ name: p.n as string, x: p.x, z: p.z }))
}

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '')

it('projects a known shop onto its own shopfront', () => {
  const { dx, dz } = frameOffset()
  const araku = rowsOf().find((r) => r.name === 'Araku coffee')!
  const board = boardsOf().find((b) => b.name === 'Araku coffee')!
  expect(Math.hypot(araku.x - dx - board.x, araku.z - dz - board.z)).toBeLessThanOrEqual(1)
})

it('puts most same-named shops on their frontage, not merely somewhere on the street', () => {
  const { dx, dz } = frameOffset()
  const boards = new Map<string, { x: number; z: number }>()
  for (const b of boardsOf()) if (!boards.has(key(b.name))) boards.set(key(b.name), b)
  const distances: number[] = []
  for (const r of rowsOf()) {
    const p = boards.get(key(r.name))
    if (p) distances.push(Math.hypot(r.x - dx - p.x, r.z - dz - p.z))
  }
  expect(distances.length).toBeGreaterThanOrEqual(30)
  const close = distances.filter((d) => d <= 3).length
  // names that appear more than once in the dataset can point at another branch; the frame is
  // right when the great majority of the matched names land on their own frontage
  expect(close).toBeGreaterThanOrEqual(distances.length * 0.8)
})
