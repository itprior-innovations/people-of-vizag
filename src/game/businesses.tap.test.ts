import { expect, it } from 'vitest'
import { rayHitsPlot } from './businesses'

/**
 * The tap has to land on the building, not near a projected dot.
 *
 * Before this, any tap within a 173 px circle around a shop's projected anchor counted, which at
 * 14 m covered the whole frontage and the sky above it, so every tap on a row opened whichever
 * business was nearest in the world.
 */
const plot = { x: 0, z: 0, w: 10, d: 8, rot: 0, h: 12 }

it('hits a building straight ahead', () => {
  expect(rayHitsPlot(0, 2, 20, 0, 0, -1, plot)).toBeCloseTo(16, 5)
})

it('misses the sky above the roofline', () => {
  // a ray well above the 12 m top of the building, angled down but passing over it
  expect(rayHitsPlot(0, 20, 20, 0, 0, -1, plot)).toBeNull()
})

it('misses beside the building', () => {
  expect(rayHitsPlot(30, 2, 20, 0, 0, -1, plot)).toBeNull()
})

it('respects the plot rotation', () => {
  // rotated a quarter turn, the 10 m width runs along z and the 8 m depth along x
  const turned = { ...plot, rot: Math.PI / 2 }
  expect(rayHitsPlot(0, 2, 20, 0, 0, -1, turned)).toBeCloseTo(15, 5) // hits the 5 m half-width face
  expect(rayHitsPlot(6, 2, 20, 0, 0, -1, turned)).toBeNull() // 6 m out is past the 4 m half-depth
})

it('reports the near face, so the nearest building wins', () => {
  const near = { x: 0, z: 0, w: 10, d: 8, rot: 0, h: 12 }
  const far = { x: 0, z: -30, w: 10, d: 8, rot: 0, h: 12 }
  const a = rayHitsPlot(0, 2, 20, 0, 0, -1, near)!
  const b = rayHitsPlot(0, 2, 20, 0, 0, -1, far)!
  expect(a).toBeLessThan(b)
})
