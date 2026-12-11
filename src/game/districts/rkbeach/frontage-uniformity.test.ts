import { expect, it } from 'vitest'
import { FRONTAGE } from './frontage'

/**
 * A generated row must never render as a run of identical blocks.
 *
 * Every district is built from the same OSM data, and most footprints carry no level tag and no
 * colour, so a single flat fallback turns a whole frontage into one repeated block: heights that
 * never move, the same paint every plot. That reads as generated from across the road, and it
 * cannot be caught by looking at one frame, because each individual building looks fine.
 *
 * This is the pipeline rule: more than three identical heights, or three identical wall colours,
 * in a row along the road fails the build. It applies to every district that renders a frontage.
 */
const RUN = 3

function longestRun<T>(xs: T[]): number {
  let best = 1
  let run = 1
  for (let i = 1; i < xs.length; i++) {
    run = xs[i] === xs[i - 1] ? run + 1 : 1
    if (run > best) best = run
  }
  return best
}

it('never repeats one height or one wall colour more than three plots in a row', () => {
  const row = [...FRONTAGE].sort((a, b) => a.s - b.s)
  expect(row.length).toBeGreaterThan(10)
  const heights = longestRun(row.map((p) => p.floors))
  const walls = longestRun(row.map((p) => p.wall))
  expect({ heights, walls }).toEqual({ heights: expect.any(Number), walls: expect.any(Number) })
  expect(heights).toBeLessThanOrEqual(RUN)
  expect(walls).toBeLessThanOrEqual(RUN)
})

it('varies height along the row rather than sitting in one band', () => {
  const row = [...FRONTAGE].sort((a, b) => a.s - b.s)
  const floors = new Set(row.map((p) => p.floors))
  expect(floors.size).toBeGreaterThanOrEqual(3)
})
