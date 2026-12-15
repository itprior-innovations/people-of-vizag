import { describe, it, expect } from 'vitest'
import { projectLatLon, ORIGIN } from './geo'
import { dockLabel } from './hud/dockLabel'

/**
 * The arithmetic a wrong number would cost trust on: the projection that turns a published coordinate
 * into the scene's metres, and the one number the client reads off the dock.
 */
describe('projectLatLon', () => {
  it('maps the district origin to zero', () => {
    const p = projectLatLon(ORIGIN.lat, ORIGIN.lon)
    expect(p.x).toBeCloseTo(0, 6)
    expect(p.z).toBeCloseTo(0, 6)
  })

  it('puts a known OSM point where the scene has it: Majestic Towers way/263983142', () => {
    const p = projectLatLon(17.7138564, 83.318971)
    expect(p.x).toBeCloseTo(-480.5, 0)
    expect(p.z).toBeCloseTo(-39.7, 0)
  })

  it('puts Visakha Eye Hospital where its own polygon sits', () => {
    const p = projectLatLon(17.7320899, 83.3321611)
    expect(p.x).toBeCloseTo(919.0, 0)
    expect(p.z).toBeCloseTo(-2069.4, 0)
  })

  it('increases x east and z south, which is the scene the buildings were built in', () => {
    const east = projectLatLon(ORIGIN.lat, ORIGIN.lon + 0.001)
    const south = projectLatLon(ORIGIN.lat - 0.001, ORIGIN.lon)
    expect(east.x).toBeGreaterThan(0)
    expect(east.z).toBeCloseTo(0, 6)
    expect(south.z).toBeGreaterThan(0)
    expect(south.x).toBeCloseTo(0, 6)
  })
})

describe('dockLabel', () => {
  it('shows the fraction behind ?qa=1', () => {
    expect(dockLabel(43, 82, true)).toBe('43 OF 82 WALKABLE')
  })

  it('shows one number to a visitor', () => {
    expect(dockLabel(43, 82, false)).toBe('43')
  })

  it('never shows a fraction a visitor would read as places they can visit', () => {
    expect(dockLabel(43, 82, false)).not.toMatch(/OF|WALKABLE/)
  })
})
