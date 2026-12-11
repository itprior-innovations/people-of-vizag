import { describe, it, expect } from 'vitest'
import { boardable } from './boards'
import shops from '../../../../public/shops_jagadamba.json'

/**
 * The district chip sits in the top-left corner of the screen, and a board behind it can read as
 * broken lettering: at 1280 the chip covered all of "JAGADAMBA CLOC" and the scene looked like it
 * carried a sign reading K TOWER. The board was a mapped artwork, not a signboard, so the class is
 * gone. This holds the class out: a statue or a clock tower must not get a board back.
 */
describe('world boards', () => {
  it('does not board a monument, a statue or a fountain', () => {
    const rows = shops as { n: string; k: string; x: number; z: number }[]
    const kept = boardable(rows).map((r) => r.n)
    expect(kept).not.toContain('Jagadamba Clock Tower')
    expect(kept).not.toContain('Telugu Thalli Statue')
    expect(kept).not.toContain('Musical Fountain')
  })

  it('still boards a shopfront', () => {
    const rows = shops as { n: string; k: string; x: number; z: number }[]
    const kept = boardable(rows)
    expect(kept.length).toBeGreaterThan(700)
    expect(kept.some((r) => r.k === 'restaurant')).toBe(true)
  })
})
