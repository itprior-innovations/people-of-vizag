import { expect, it } from 'vitest'
import { buildData, type Raw } from '../osmkit/data'
import district from './osm.json'

it('spawns on mapped Dwaraka Nagar 4th Lane and keeps portal arrival clear', () => {
  const data = buildData(district as unknown as Raw)
  const [x, z] = data.spawn
  const namedRoad = data.roads.find((r) => r.n === '4 th Lane Dwaraka nagar')!
  expect(namedRoad.p).toContainEqual([x, z])
  expect(data.surface(x, z)).toBe('asphalt')
  for (const [px, pz] of [[x, z], [x + 14, z], [x + 14, z - 6.5]]) {
    expect(data.isSea(px, pz)).toBe(false)
    expect(data.colliders.some((b) => px > b.min[0] - 1 && px < b.max[0] + 1 && pz > b.min[2] - 1 && pz < b.max[2] + 1)).toBe(false)
  }
})
