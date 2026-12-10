import type { AABB } from '../../layout'
import type { V2 } from '../rkbeach/osm'

// Generic OSM district data (ODbL, (c) OpenStreetMap contributors). Built by scripts/osm2district.py.
// Building heights use OSM levels/height when tagged, otherwise they are INFERRED from the building type.

type RawB = { p: V2[]; l: number | null; h: number | null; t: string; n: string; s?: string[] }
export type Raw = { origin: [number, number]; roads: { k: string; w: number; n: string; p: V2[] }[]; buildings: RawB[]; areas: { k: string; n: string; p: V2[] }[]; coast: V2[]; spawn: V2; face?: number }
export type Bld = { p: V2[]; h: number; color: string; inferred: boolean; name: string; t: string; shops: string[]; bb: [number, number, number, number] }

const WALLS = ['#E8D9BC', '#E2B88A', '#C98F6E', '#B7CBB5', '#9DB9CC', '#E0C873', '#D8D2C4', '#C77B63', '#D8B3C4', '#EFE6CA', '#A8584A', '#7F9C8E', '#D9A441', '#8FA3B8', '#C9C2B2', '#BE6F4E']
const hash = (i: number) => {
  let x = (i + 1) * 2654435761
  x ^= x >>> 15
  return ((x >>> 0) % 10007) / 10007
}
export function inPoly(x: number, z: number, p: V2[]) {
  let c = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i]
    const [xj, zj] = p[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c
  }
  return c
}

const STOREY = 3.2
/** Footprint area in m² (shoelace). */
function footprint(p: V2[]) {
  let a = 0
  for (let i = 0; i < p.length; i++) {
    const [x1, z1] = p[i]
    const [x2, z2] = p[(i + 1) % p.length]
    a += x1 * z2 - x2 * z1
  }
  return Math.abs(a) / 2
}

/** How many storeys a building type scales a plot to (1 = the footprint's own base). */
const TYPE_SCALE: Record<string, number> = { house: 0.7, apartments: 1.9, commercial: 1.3, hotel: 1.8, hospital: 1.5, school: 0.9, industrial: 0.45, worship: 0.55, shed: 0.4, construction: 0.5, kiosk: 0.35, transport: 0.9, government: 1.2 }

/**
 * Storeys when OSM has neither building:levels nor height. The footprint sets the base (a 60 m² plot and a
 * 900 m² apartment block are not the same building) and the type scales it, so a lane of houses stays low
 * and the apartment blocks stand up out of it instead of every box landing on the same 2-4 floors.
 */
function storeysFor(b: RawB, r: number) {
  const a = footprint(b.p)
  const base = a < 60 ? 2 : a < 110 ? 2.6 : a < 180 ? 3.4 : a < 300 ? 4.2 : a < 600 ? 5 : 5.6
  const scale = TYPE_SCALE[b.t] ?? 1
  const jitter = r < 0.25 ? -1 : r > 0.82 ? 1 : 0
  return Math.max(1, Math.min(14, Math.round(base * scale) + jitter))
}

export function buildData(raw: Raw) {
  const BUILDINGS: Bld[] = raw.buildings.map((b, i) => {
    const r = hash(i)
    const inferred = !b.h && !b.l
    let h = b.h ?? (b.l ? b.l * STOREY : 0)
    if (!h) h = storeysFor(b, r) * (b.t === 'industrial' || b.t === 'shed' ? 4.2 : STOREY)
    const xs = b.p.map((q) => q[0])
    const zs = b.p.map((q) => q[1])
    return { p: b.p, h, color: '#' + [0, 1, 2].map((k) => { const c = parseInt(WALLS[Math.floor(hash(i + 77) * WALLS.length)].slice(1 + k * 2, 3 + k * 2), 16); return Math.max(0, Math.min(255, Math.round(c * (0.82 + hash(i * 3 + k + 5) * 0.28)))).toString(16).padStart(2, '0') }).join(''), inferred, name: b.n, t: b.t, shops: b.s ?? [], bb: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] }
  })
  const colliders: AABB[] = []
  const CELL = 2.5
  for (const b of BUILDINGS) {
    let any = false
    for (let z = b.bb[2] + CELL / 2; z < b.bb[3]; z += CELL) {
      let run: number | null = null
      for (let x = b.bb[0] + CELL / 2; x < b.bb[1] + CELL; x += CELL) {
        const inside = x < b.bb[1] + CELL / 2 && inPoly(x, z, b.p)
        if (inside && run === null) run = x - CELL / 2
        if (!inside && run !== null) {
          colliders.push({ min: [run, 0, z - CELL / 2], max: [x - CELL / 2, 30, z + CELL / 2] })
          run = null
          any = true
        }
      }
    }
    if (!any) colliders.push({ min: [b.bb[0], 0, b.bb[2]], max: [b.bb[1], 30, b.bb[3]] })
  }
  // Sea side of the coastline: OSM keeps water on the right of travel.
  const C = raw.coast
  const isSea = (x: number, z: number) => {
    if (C.length < 2) return false
    let best = 1e18
    let side = 0
    for (let i = 1; i < C.length; i++) {
      const [ax, az] = C[i - 1]
      const [bx, bz] = C[i]
      const dx = bx - ax
      const dz = bz - az
      const L2 = dx * dx + dz * dz || 1
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2))
      const d = (x - (ax + dx * t)) ** 2 + (z - (az + dz * t)) ** 2
      if (d < best) {
        best = d
        side = dx * (z - az) - dz * (x - ax) // >0: right of travel in x-east, z-south coordinates
      }
    }
    return side > 0
  }
  const surface = (x: number, z: number): 'asphalt' | 'pavers' | 'grass' => {
    for (const r of raw.roads) {
      if (r.k === 'footway' || r.k === 'steps' || r.k === 'cycleway' || r.k === 'path') continue
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1]
        const [bx, bz] = r.p[i]
        const dx = bx - ax
        const dz = bz - az
        const L2 = dx * dx + dz * dz || 1
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2))
        if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < r.w / 2) return 'asphalt'
      }
    }
    return 'pavers'
  }
  return { ...raw, BUILDINGS, colliders, isSea, surface }
}
export type DistrictData = ReturnType<typeof buildData>
