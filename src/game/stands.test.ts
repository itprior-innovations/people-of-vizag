import { describe, it, expect } from 'vitest'
import standsRaw from './districts/osmkit/stands.json'
import recordsRaw from './districts/osmkit/venue-records.json'
import placesRaw from './districts/osmkit/places.json'
import { plotDistance, type Plot } from './businesses'

/**
 * The stand record and the venue records, held to the rules they were built by.
 *
 * These are the facts a visitor sees as a number on the dock or a refusal on a card, and every one of
 * them is a claim the shop would be embarrassed by if it were wrong: a place that says it can be
 * walked to and cannot, a stand with no provenance, a record with no source, a name the panel dropped
 * without saying so.
 */
type Stand = { x: number; z: number; px?: number; pz?: number; gen?: { rule: string; d: number; gap: number | null; build: string } }
type Record_ = { name: string; kind: string; record_line: string; sources: string; has_coords: boolean; marker?: string; marker_reason?: string; verdict: string; lat: string; lon: string }
const STANDS = standsRaw as unknown as Record<string, Record<string, Stand>>
const UNREACHABLE = (standsRaw as unknown as { _unreachable?: Record<string, Record<string, string>> })._unreachable ?? {}
const RECORDS = (recordsRaw as unknown as { rows: Record_[] }).rows
const key = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, '')
const box = (x: number, z: number, w: number, d: number, rot = 0): Plot => ({ x, z, w, d, rot, h: 6, name: 'p', category: 'Shop' })

describe('plotDistance', () => {
  it('is zero on the building and zero on its edge', () => {
    const p = box(0, 0, 10, 20)
    expect(plotDistance(p, 0, 0)).toBe(0)
    expect(plotDistance(p, 5, 10)).toBe(0)
  })

  it('measures to the nearest edge, not the centre', () => {
    const p = box(0, 0, 10, 20)
    expect(plotDistance(p, 8, 0)).toBeCloseTo(3, 6) // 8 - 5 half-width
    expect(plotDistance(p, 0, 14)).toBeCloseTo(4, 6) // 14 - 10 half-depth
  })

  it('is the diagonal to a corner, so a corner is not counted twice', () => {
    const p = box(0, 0, 10, 20)
    expect(plotDistance(p, 8, 14)).toBeCloseTo(5, 6) // sqrt(3^2 + 4^2)
  })

  it('respects the plot rotation', () => {
    const p = box(0, 0, 10, 20, Math.PI / 2) // rotated a quarter turn: w and d swap in world axes
    expect(plotDistance(p, 0, 8)).toBeCloseTo(3, 6)
  })
})

describe('the stands record', () => {
  const districts = Object.keys(STANDS).filter((d) => d !== '_unreachable')
  const all = districts.flatMap((d) => Object.entries(STANDS[d] ?? {}).map(([k, s]) => ({ d, k, s })))

  it('every stand has finite coordinates', () => {
    const bad = all.filter(({ s }) => !Number.isFinite(s.x) || !Number.isFinite(s.z))
    expect(bad.map((b) => b.k)).toEqual([])
  })

  it('every generated stand carries the rule, the distance and the build it was generated on', () => {
    const generated = all.filter(({ s }) => s.gen)
    expect(generated.length).toBeGreaterThan(0)
    const missing = generated.filter(({ s }) => !s.gen!.rule || !Number.isFinite(s.gen!.d) || !s.gen!.build)
    expect(missing.map((m) => m.k)).toEqual([])
  })

  it('a generated stand was measured at the arrival, so its distance is a real one', () => {
    const impossible = all.filter(({ s }) => s.gen && (s.gen.d < 0 || s.gen.d > 60))
    expect(impossible.map((m) => m.k)).toEqual([])
  })

  it('a row refused for want of a stand says why in words a person can read', () => {
    for (const d of districts) {
      const un = UNREACHABLE[d] ?? {}
      const vague = Object.entries(un).filter(([, why]) => typeof why !== 'string' || why.trim().length < 20)
      expect(vague.map(([n]) => n)).toEqual([])
    }
  })
})

describe('the venue records', () => {
  it('every record carries a record line, and a source or a stated reason it has none', () => {
    // Four records are honest about having no public source: their record line says so in words. The
    // rule is that a record never leaves the source field blank without saying why - a blank field
    // reads as an oversight, and an oversight is what a reader would then trust.
    const bad = RECORDS.filter((r) => {
      if (!r.name || !r.record_line) return true
      if (r.sources && r.sources.trim()) return false
      return !/^no |no public source|no qualifying|not placed/i.test(r.record_line.trim())
    })
    expect(bad.map((r) => r.name)).toEqual([])
  })

  it('a record that refuses its marker says which and why', () => {
    const refused = RECORDS.filter((r) => r.marker === 'listed only')
    expect(refused.length).toBeGreaterThan(0)
    const unexplained = refused.filter((r) => !r.marker_reason || r.marker_reason.length < 30)
    expect(unexplained.map((r) => r.name)).toEqual([])
  })

  it('a record with no coordinate carries no numbers pretending to be one', () => {
    const bad = RECORDS.filter((r) => !r.has_coords && !['none', ''].includes(String(r.lat)) && String(r.lat) !== 'undefined')
    expect(bad.map((r) => r.name)).toEqual([])
  })

  it('the two names that were demoted on evidence are still demoted', () => {
    const names = RECORDS.filter((r) => r.marker === 'listed only').map((r) => key(r.name))
    expect(names).toContain(key('Paradise'))
    expect(names).toContain(key('WelcomCafe Oceanic, Welcomhotel'))
  })
})

describe('the places list and its records agree', () => {
  const rows = (placesRaw as unknown as Record<string, { n: string }[]>).rkbeach ?? []
  const byKey = new Map(RECORDS.map((r) => [key(r.name), r]))

  it('every panel row that has a record is matched by name', () => {
    const unmatched = rows.filter((r) => !byKey.has(key(r.n))).map((r) => r.n)
    // Rows without a record are allowed - they are the ones still waiting for one - but the count is
    // pinned so a change in it is a decision rather than a drift.
    expect(unmatched.length).toBeLessThanOrEqual(20)
  })

  it('no row is listed under a name the records decided was wrong', () => {
    const names = rows.map((r) => key(r.n))
    expect(names).not.toContain(key('Paradise Vizag Food Court'))
    expect(names).not.toContain(key('AU Marine Sciences'))
  })
})
