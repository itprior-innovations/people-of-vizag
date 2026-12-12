import { registerDistrict } from '../active'
import { coastZ, ARRIVAL, PALMS, PORTAL, SPAWN, SUB, OSM_ZONE, osmColliders, POIS, ROADS } from './osm'
import { FRONTAGE_COLLIDERS } from './frontage'

// RK Beach, Visakhapatnam, built from OpenStreetMap: real Beach Road, real building
// footprints, the real shoreline. INS Kursura sits on the sand opposite Kali Temple.

const near = (x: number, z: number, d: number) => ({ x: SPAWN.x + x, z: SPAWN.z + z, d })

/**
 * Residents stand on paving, never in a carriageway. The test is the district's own surface map,
 * the same one the street is painted from, so a person can never end up standing in the road that
 * the renderer drew - the two cannot disagree the way a hand-measured road width can.
 */
const onCycleway = (x: number, z: number, margin = 1.2) => {
  for (const r of ROADS) {
    if (r.k !== 'cycleway') continue
    for (let i = 1; i < r.p.length; i++) {
      const [ax, az] = r.p[i - 1]
      const [bx, bz] = r.p[i]
      const dx = bx - ax
      const dz = bz - az
      const L2 = dx * dx + dz * dz || 1
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2))
      if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < r.w / 2 + margin) return true
    }
  }
  return false
}

// The surface map paints a cycleway as paving, because a bike lane is paved. It is still a lane of
// traffic, and a resident standing in it reads as a bug, so people keep off it as well as the road.
const onPaving = (x: number, z: number) => OSM_ZONE.surface(x, z) !== 'asphalt' && !onCycleway(x, z)

/** The nearest paving to an authored spot, searched outward in rings: a profile's spot is where
 *  somebody belongs, not a survey of the kerb, so it is snapped rather than hand-edited. */
const pavingNear = (x: number, z: number): [number, number] => {
  if (onPaving(x, z)) return [x, z]
  for (let r = 1; r <= 30; r += 1) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      const px = x + Math.cos(a) * r
      const pz = z + Math.sin(a) * r
      if (onPaving(px, pz)) return [px, pz]
    }
  }
  return [x, z]
}
const cafes = POIS.filter((p) => p.k === 'cafe' || p.k === 'restaurant').slice(0, 3)

registerDistrict({
  id: 'rkbeach',
  colliders: [
    ...osmColliders,
    ...FRONTAGE_COLLIDERS,
    // The sanctum, so you walk round the shrine instead of through it. This box used to be the
    // whole plinth at 9 m tall, which walled the shrine off: an arrival inside the compound stood
    // six metres from a nine-metre face and the frame was a wall. The plinth is a step, not a wall,
    // and the sanctum it was meant to describe is 9 by 8 in plan and 6 m tall.
    { min: [-500.5, 0, 121], max: [-491.5, 6, 129] },
  ],
  ground: () => 0,
  blocked: (x, z) => z > coastZ(x) + 6,
  peopleOk: onPaving,
  peopleHome: pavingNear,
  surface: (x, z) => OSM_ZONE.surface(x, z),
  landmarks: [
    { x: PORTAL.x, z: PORTAL.z, r: 8, label: 'PORTAL PLAZA' },
    { x: SUB.x, z: SUB.z, r: 18, label: 'INS KURSURA · SUBMARINE MUSEUM' },
    { x: -494, z: 122, r: 24, label: 'KALI TEMPLE', stand: { x: -488.8, z: 137 } },
    { x: 545, z: -476, r: 90, label: 'AU CONVENTION CENTRE' },
    { x: -150, z: 50, r: 120, label: 'RK BEACH' },
    { x: 0, z: 0, r: 460, label: 'BEACH ROAD' },
  ],
  guide: [
    { x: SUB.x, z: SUB.z - 12, r: 22, title: 'Reach the submarine museum', hint: 'INS Kursura' },
    { x: 20, z: -125, r: 30, title: 'Walk up Beach Road', hint: 'Finish at the promenade' },
  ],
  area: 'BEACH ROAD',
  spawn: SPAWN,
  portal: PORTAL,
  arrival: ARRIVAL,
  spots: {
    'rk-submarine': { label: 'SUBMARINE MUSEUM', blurb: 'By the INS Kursura', slots: [[SUB.x + 10, SUB.z - 8, 0], [SUB.x - 4, SUB.z - 8, 0.4], [SUB.x + 2, SUB.z + 8, 3]] },
    'rk-promenade': { label: 'BEACH ROAD', blurb: 'Facing the Bay of Bengal', slots: [[SPAWN.x + 6, SPAWN.z + 6, 0], [SPAWN.x + 12, SPAWN.z + 2, 0], [SPAWN.x - 6, SPAWN.z + 10, 0]] },
    'rk-portal': { label: 'PORTAL PLAZA', blurb: 'Where travellers arrive', slots: [[PORTAL.x - 4, PORTAL.z + 3, Math.PI], [PORTAL.x + 4, PORTAL.z + 3, Math.PI], [PORTAL.x, PORTAL.z + 6, Math.PI]] },
    'rk-sand': { label: 'ON THE SAND', blurb: 'Barefoot by the water', slots: [[SPAWN.x - 20, SPAWN.z + 50, 0.4], [SPAWN.x + 20, SPAWN.z + 40, -0.4], [SPAWN.x, SPAWN.z + 60, 0]] },
  },
  breaks: cafes.map((c) => ({ x: c.x, z: c.z + 2.5, face: 0 })),
  trees: PALMS.map((t) => ({ x: t.x, z: t.z })),
  radio: [SPAWN.x + 4, 2.4, SPAWN.z + 3],
  orbit: [SUB.x + 10, 8, SUB.z - 20],
})
void near
