import { describe, it, expect } from 'vitest'
import { pickFacing, type Plot } from './businesses'

/**
 * The shop facing a landmark, not the shop nearest to it.
 *
 * At the Kali Temple the nearest plot centre was a MOBILES 9.8 m from the temple edge, while the plot
 * whose frontage the temple actually faces was a TIFFIN 5.8 m along the row from its centroid, so the
 * card offered the neighbour. The rule held here: a plot whose own frontage span covers the point
 * wins over a nearer plot outside that span, and distance along the row breaks the remaining ties.
 *
 * With rot 0 the row runs along -z (dir) and its depth runs along x (perp), so a plot's w is measured
 * along the row.
 */
const plot = (x: number, z: number, w: number, n: string): Plot => ({ x, z, w, d: 12, rot: 0, h: 6, name: n, category: 'Shop' })

describe('pickFacing', () => {
  it('prefers the plot whose frontage span covers the point over a nearer one outside it', () => {
    const near = plot(0, -5, 4, 'NEXT DOOR') // 5.0 m away, span 4 m: the point is outside it
    const facing = plot(6, -5.9, 12, 'FACING') // 8.4 m away, span 12 m: the point is inside it
    expect(Math.hypot(near.x, near.z)).toBeLessThan(Math.hypot(facing.x, facing.z))
    expect(pickFacing([near, facing], 0, 0)?.name).toBe('FACING')
  })

  it('takes the nearest along the row when no span covers the point', () => {
    expect(pickFacing([plot(0, 0, 4, 'A'), plot(0, -30, 4, 'B')], 0, -22)?.name).toBe('B')
  })

  it('gives up on a landmark far back from the road', () => {
    expect(pickFacing([plot(0, 0, 12, 'A')], -400, 0, 45)).toBe(null)
  })
})
