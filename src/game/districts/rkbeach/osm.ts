import { portalColliders } from '../koramangala'
import type { AABB } from '../../layout'
import raw from './osm.json'
import heights from './heights.json'
import provisionalRaw from './osm-provisional.json'

// Real RK Beach, Visakhapatnam, from OpenStreetMap (ODbL, © OpenStreetMap contributors).
// Local metres: +X east, +Z south, origin 17.7135°N 83.3235°E. Building heights come from
// OSM levels/height where tagged, otherwise inferred from the building type (marked `inferred`).

export type V2 = [number, number]
type RawBuilding = { p: V2[]; l: number | null; h: number | null; t: string; n: string }
export type HeightConf = 'measured' | 'derived_levels' | 'inferred' | 'unmatched'
export type OsmBuilding = { p: V2[]; h: number; color: string; inferred: boolean; name: string; bb: [number, number, number, number]; conf: HeightConf; err: number | null }
export type OsmRoad = { k: string; w: number; n: string; p: V2[] }
export type OsmArea = { k: string; n: string; p: V2[] }
export type OsmPoi = { n: string; k: string; x: number; z: number }

const data = raw as unknown as { roads: OsmRoad[]; buildings: RawBuilding[]; areas: OsmArea[]; coast: V2[][]; pois: OsmPoi[] }

/**
 * The 193 footprints pulled on 2026-12-14 are provisional: no height source of their own and no
 * material, so in the default view they render as dark slabs that hide the promenade. A frame taken
 * from that scene shows a place nobody would ship. They stay off unless asked for: ?buildings=provisional.
 * When the Overture re-source lands they replace this file rather than joining it, so the district
 * keeps one source of truth.
 */
const WANT = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('buildings') : null
// QA: ?buildings=none drops the footprints, ?buildings=provisional adds the 193 pulled on 2026-12-14,
// ?buildings=all is both. One flag per source, so a frame can be attributed to a source instead of to
// a guess about which of them is drawing the thing on screen.
const SOURCE_BUILDINGS: RawBuilding[] =
  WANT === 'none'
    ? []
    : WANT === 'provisional' || WANT === 'all'
      ? [...data.buildings, ...(provisionalRaw as unknown as { buildings: RawBuilding[] }).buildings]
      : data.buildings

export const ROADS = data.roads.map((r) => ({ ...r, w: r.k === 'primary' ? 8 : r.w }))
export const AREAS = data.areas
export const COAST: V2[] = [...data.coast[0], ...data.coast[1].slice(1)]
export const POIS = data.pois.filter((p) => p.n)

const WALLS = ['#F1E6CF', '#F3D9B4', '#E9C9B6', '#D9E6DA', '#CFE0EA', '#EFE2A8', '#F4EFE6', '#E3B9A3', '#E8D3E0', '#F6F0DA']
const hash = (i: number) => {
  let x = (i + 1) * 2654435761
  x ^= x >>> 15
  return ((x >>> 0) % 10007) / 10007
}

const inFootprint = (x: number, z: number, poly: V2[]) => {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]
    const [xj, zj] = poly[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c
  }
  return c
}
/**
 * Ground a mapped place of worship owns. A footprint whose middle falls inside one is dropped: the
 * Kali Temple compound had five unnamed OSM footprints standing on it, so the landmark walked you
 * into a shop's back wall and the temple had nowhere to stand. The landmark builds its own building
 * on that ground (rkbeach/World.tsx) and the colliders below are built from this same list.
 */
const HEIGHT_BY_I = new Map((heights.buildings as { i: number; h: number; conf: HeightConf; err: number | null }[]).map((x) => [x.i, x]))
const WORSHIP_GROUND = data.areas.filter((a) => a.k === 'place_of_worship' && (a.p?.length ?? 0) > 2).map((a) => a.p as V2[])
/**
 * Measured precincts, in this district's frame, from the dedicated reality records. A footprint that
 * OVERLAPS one is dropped, not only one whose centre falls inside: the centre test let a 1,918 m2
 * block stand across the Kali Temple's forecourt because its middle sat two metres outside the
 * compound polygon. The precinct here is the record's own bounds - 104.4 m east-west by 54.5 m
 * north-south - so the forecourt, the wall and the parking are the temple's ground and nothing else
 * is built on them. A rule on the bounds survives the next osm.json regeneration; hand-deleting
 * buildings does not.
 */
const PRECINCTS: [number, number, number, number][] = [
  // The record's own bounds are the temple ways plus the forecourt parking. The frontage strip
  // between those ways and the road edge is the temple's too - the record puts no shop row on its
  // frontage - so the south edge runs to the road rather than stopping at the parking polygon.
  [-523.4, 99.2, -418.9, 166.0], // Kali Temple, RK Beach (vizag-kali-temple-detail)
]
const overlapsPrecinct = (x0: number, z0: number, x1: number, z1: number) =>
  PRECINCTS.some(([ax, az, bx, bz]) => x0 < bx && x1 > ax && z0 < bz && z1 > az)

const FOOTPRINTS = SOURCE_BUILDINGS.map((b, i) => ({ b, i })).filter(({ b }) => {
  const xs = b.p.map((q) => q[0])
  const zs = b.p.map((q) => q[1])
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minZ = Math.min(...zs)
  const maxZ = Math.max(...zs)
  if (overlapsPrecinct(minX, minZ, maxX, maxZ)) return false
  return !WORSHIP_GROUND.some((poly) => inFootprint((minX + maxX) / 2, (minZ + maxZ) / 2, poly))
})

export const BUILDINGS: OsmBuilding[] = FOOTPRINTS.map(({ b, i }) => {
  const r = hash(i)
  // Heights come from the heights line (heights.json): one entry per osm.json footprint, keyed by
  // its index, so the filtered list here still finds the right one. Its `.conf` says how each number
  // was arrived at, and the confidence frame colours by it. Never infer a second set in parallel.
  const hb = HEIGHT_BY_I.get(i)
  const inferred = hb ? hb.conf === 'inferred' || hb.conf === 'unmatched' : !b.h && !b.l
  let h = hb?.h ?? b.h ?? (b.l ? b.l * 3.2 : 0)
  if (!h) {
    if (b.t === 'kiosk') h = 3
    else if (b.t === 'house') h = 6.4
    else if (b.t === 'apartments') h = 3.2 * (5 + Math.floor(r * 4))
    else if (b.t === 'commercial') h = 3.2 * (3 + Math.floor(r * 3))
    else h = 3.2 * (2 + Math.floor(r * 4))
  }
  const xs = b.p.map((q) => q[0])
  const zs = b.p.map((q) => q[1])
  return { p: b.p, h, color: WALLS[Math.floor(hash(i + 77) * WALLS.length)], inferred, name: b.n, bb: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)], conf: (hb?.conf ?? (inferred ? 'inferred' : 'measured')) as HeightConf, err: hb?.err ?? null }
})

export function inPoly(x: number, z: number, p: V2[]) {
  let c = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i]
    const [xj, zj] = p[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c
  }
  return c
}
export const inBuilding = (x: number, z: number) => BUILDINGS.some((b) => x >= b.bb[0] && x <= b.bb[1] && z >= b.bb[2] && z <= b.bb[3] && inPoly(x, z, b.p))

// Beach Road line (approx.) and the shoreline.
export const roadZ = (x: number) => 105 - 0.524 * (x + 389)
// The waterline height by x. This is asked millions of times while routing (the
// walkability grid tests every cell), and the segment scan was the whole cost of a
// path search, so it is sampled once into a metre-wide table instead.
let coastTable: Float32Array | null = null
let coastX0 = 0
export function coastZ(x: number) {
  if (!coastTable) {
    let minX = Infinity
    let maxX = -Infinity
    for (const q of COAST) {
      if (q[0] < minX) minX = q[0]
      if (q[0] > maxX) maxX = q[0]
    }
    coastX0 = Math.floor(minX) - 1
    const n = Math.ceil(maxX) - coastX0 + 2
    const t = new Float32Array(n).fill(1e9)
    for (let i = 1; i < COAST.length; i++) {
      const [x0, z0] = COAST[i - 1]
      const [x1, z1] = COAST[i]
      if (x1 === x0) continue
      const lo = Math.max(0, Math.ceil(Math.min(x0, x1) - coastX0))
      const hi = Math.min(n - 1, Math.floor(Math.max(x0, x1) - coastX0))
      for (let k = lo; k <= hi; k++) t[k] = z0 + ((z1 - z0) * (coastX0 + k - x0)) / (x1 - x0)
    }
    coastTable = t
  }
  const i = Math.round(x) - coastX0
  return i >= 0 && i < coastTable.length ? coastTable[i] : 1e9
}

export const ROAD_DIR: V2 = [0.887, -0.461]
const at = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('at') : null // QA: ?at=x,z,face
const atv = at ? at.split(',').map(Number) : null
// On the footpath at the north end of the row, facing down Beach Road with the shops on one side and
// the sea on the other. It used to stand out on the sand at (-318, 157), where the first thing anyone
// saw was a wall of sand with the submarine's hull across the top third. face = atan2(dx, dz) along
// the row, because the camera yaw is face + PI and looks along (sin face, cos face).
export const SPAWN = atv && atv.length >= 2 && atv.every(Number.isFinite) ? { x: atv[0], z: atv[1], face: atv[2] ?? 0 } : { x: -506.5, z: 167.5, face: 2.1 }
// INS Kursura, placed on the OSM grounds centre: way 635582175, tagged park, "INS Kursura
// Submarine Museum", 17.7170864, 83.3298119, projected with this district's own transform
// (x = (lon - 83.3235) * 106100, z = -(lat - 17.7135) * 111320). The hull is a separate OSM
// object, way 170618228, "INS Kursura Museum", attraction, 17.7172973, 83.3301853, 44 m from the
// grounds centre; that is the hull, not a disagreement about the place. The old anchor,
// (-372, 158), was 1,190 m from this point and made the distance from the Kali Temple read a tenth
// of its real 1,278.6 m. That figure is STRAIGHT LINE only: no walking route or walking distance
// between the two is published anywhere, and nothing derived from it may be presented as one.
export const SUB = { x: 669.7, z: -399.2, rot: 0.46, len: 91.3, r: 4 }
// The portal stands on the landward footpath of Beach Road, against the row, not out on the
// promenade: mid-promenade it was a 4.3 m glowing ring on open paving, the first thing anyone
// saw from the sand. Here it reads as a kiosk on the footpath, and the row of shopfronts is what
// fills the arrival view. It faces the road (face 0), so a walker coming up the promenade meets
// its face rather than its back.
export const PORTAL = { x: -405, z: 107, face: 0 }
// Arrival lands on the promenade, out of the carriageway, turned west down the row: the first thing
// a traveller sees is the frontage with the portal standing on the footpath in front of it, and the
// bay behind them.
export const ARRIVAL = { x: -398.5, z: 128.5, face: Math.PI + 0.75 }

// ---- colliders -------------------------------------------------------------
export const osmColliders: AABB[] = []
const CELL = 2.5
for (const b of BUILDINGS) {
  let any = false
  for (let z = b.bb[2] + CELL / 2; z < b.bb[3]; z += CELL) {
    let run: number | null = null
    let x = b.bb[0] + CELL / 2
    for (; x < b.bb[1] + CELL; x += CELL) {
      const inside = x < b.bb[1] + CELL / 2 && inPoly(x, z, b.p)
      if (inside && run === null) run = x - CELL / 2
      if (!inside && run !== null) {
        osmColliders.push({ min: [run, 0, z - CELL / 2], max: [x - CELL / 2, 30, z + CELL / 2], tag: 'building' })
        run = null
        any = true
      }
    }
  }
  if (!any) osmColliders.push({ min: [b.bb[0], 0, b.bb[2]], max: [b.bb[1], 30, b.bb[3]], tag: 'building' })
}
// the waterline: a chain of blocks so nobody walks into the Bay of Bengal
for (let i = 1; i < COAST.length; i++) {
  const [x0, z0] = COAST[i - 1]
  const [x1, z1] = COAST[i]
  const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 3)
  for (let k = 0; k <= n; k++) {
    const x = x0 + ((x1 - x0) * k) / n
    const z = z0 + ((z1 - z0) * k) / n + 1.5
    if (Math.abs(x) > 470 || Math.abs(z) > 470) continue
    osmColliders.push({ min: [x - 3, 0, z - 3], max: [x + 3, 3, z + 3], tag: 'waterline' })
  }
}
// the submarine hull
{
  const [c, s] = [Math.cos(SUB.rot), Math.sin(SUB.rot)]
  for (let t = -SUB.len / 2; t <= SUB.len / 2; t += 2) {
    const x = SUB.x + t * c
    const z = SUB.z - t * s
    osmColliders.push({ min: [x - SUB.r, 0, z - SUB.r], max: [x + SUB.r, 6, z + SUB.r], tag: 'hull' })
  }
}
osmColliders.push(...portalColliders(PORTAL.x, PORTAL.z, PORTAL.face).map((b) => ({ ...b, tag: 'portal' })))

// ---- palms along the sand edge of Beach Road --------------------------------
export const PALMS: { x: number; z: number; s: number; seed: number }[] = []
// Nothing belongs in the first few metres of the arrival: a fresh load is the only first impression
// this gets, and a palm 10 m from the spawn covered a third of the arrival frame before the visitor
// moved. 15 m is measured, not chosen: at the default camera's 62 degree field of view at 390, a
// crown about 8 m across is out of the left third of the frame by 15 m, and the nearest palm stood
// at 10.2 m from the spawn point.
const SPAWN_CLEAR = 15
for (let x = -430, i = 0; x < 430; x += 13, i++) {
  const z = roadZ(x) + 11 + (i % 2) * 3
  if (z > 430 || z < -430 || inBuilding(x, z) || z > coastZ(x) - 6) continue
  if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < SPAWN_CLEAR) continue
  PALMS.push({ x, z, s: 0.95 + hash(i) * 0.25, seed: 600 + i })
}
for (const p of PALMS) osmColliders.push({ min: [p.x - 0.28, 0, p.z - 0.28], max: [p.x + 0.28, 4, p.z + 0.28], tag: 'palm' })

// ---- ground feel -------------------------------------------------------------
export const OSM_ZONE = {
  surface(x: number, z: number): 'asphalt' | 'pavers' | 'kota' {
    if (z > roadZ(x) + 10 && z < coastZ(x)) return 'kota'
    for (const r of ROADS) {
      if (r.k === 'footway' || r.k === 'steps' || r.k === 'cycleway') continue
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
  },
}
