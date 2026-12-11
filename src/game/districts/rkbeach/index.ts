import { registerDistrict } from '../active'
import { coastZ, ARRIVAL, PALMS, PORTAL, SPAWN, SUB, OSM_ZONE, osmColliders, POIS } from './osm'
import { FRONTAGE_COLLIDERS } from './frontage'

// RK Beach, Visakhapatnam, built from OpenStreetMap: real Beach Road, real building
// footprints, the real shoreline. INS Kursura sits on the sand opposite Kali Temple.

const near = (x: number, z: number, d: number) => ({ x: SPAWN.x + x, z: SPAWN.z + z, d })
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
