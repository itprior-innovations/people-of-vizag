import { registerDistrict, type Surface } from '../active'
import { PROM_END, RK_BENCHES, RK_PALMS, RK_PORTAL, ROAD, SUBMARINE, rkColliders, rkGround } from './layout'

// RK Beach, Visakhapatnam — the seafront district: Beach Road, the promenade,
// the INS Kursura submarine museum on the sand, and the Bay of Bengal.

function surface(x: number, z: number): Surface {
  if (Math.abs(z) < ROAD) return 'asphalt'
  if (z > PROM_END) return 'kota' // sand crunch
  if (Math.hypot(x - RK_PORTAL.x, z - RK_PORTAL.z) < 3.4) return 'kota'
  return 'pavers'
}

registerDistrict({
  id: 'rkbeach',
  colliders: rkColliders,
  ground: (x, z) => rkGround(x, z) + (Math.hypot(x - RK_PORTAL.x, z - RK_PORTAL.z) < 3.4 ? 0.1 : 0),
  surface,
  landmarks: [
    { x: RK_PORTAL.x, z: RK_PORTAL.z, r: 6, label: 'PORTAL PLAZA' },
    { x: SUBMARINE.x, z: SUBMARINE.z - 5, r: 11, label: 'INS KURSURA · SUBMARINE MUSEUM' },
    { x: -16, z: -8, r: 8, label: 'ARAKU COFFEE HOUSE' },
    { x: 20, z: 40, r: 14, label: 'BAY OF BENGAL' },
    { x: 0, z: 11, r: 30, label: 'RK BEACH PROMENADE' },
    { x: 0, z: 0, r: 46, label: 'BEACH ROAD' },
  ],
  area: 'BEACH ROAD',
  spawn: { x: RK_PORTAL.x + 4, z: 11, face: Math.PI / 2 },
  portal: RK_PORTAL,
  arrival: { x: RK_PORTAL.x, z: RK_PORTAL.z - 6.5, face: Math.PI },
  spots: {
    'rk-submarine': { label: 'SUBMARINE MUSEUM', blurb: 'By the INS Kursura', slots: [[10, 24.5, -0.5], [22, 24.5, 0.5], [16, 24, 0]] },
    'rk-coffee': { label: 'ARAKU COFFEE HOUSE', blurb: 'Filter coffee on Beach Road', slots: [[-18, -8.3, Math.PI], [-13.5, -8.3, Math.PI], [-8, -8.3, Math.PI - 0.4]] },
    'rk-promenade': { label: 'THE PROMENADE', blurb: 'Facing the Bay of Bengal', slots: [[-12, 13.6, 0], [6, 13.6, 0], [24, 13.6, 0]] },
    'rk-portal': { label: 'PORTAL PLAZA', blurb: 'Where travellers arrive', slots: [[-28, 11, Math.PI / 2], [-36, 11, -Math.PI / 2], [-32, 14, Math.PI]] },
    'rk-sand': { label: 'ON THE SAND', blurb: 'Barefoot by the water', slots: [[-22, 21, 0.4], [30, 32, -0.4], [0, 30, 0]] },
  },
  breaks: [
    { x: -18, z: -8.2, face: Math.PI },
    { x: -13, z: -8.2, face: Math.PI },
    { x: -8, z: -8.2, face: Math.PI },
    ...RK_BENCHES.map((b) => ({ x: b.x, z: b.z - 0.9, face: 0 })),
  ],
  trees: RK_PALMS.map((t) => ({ x: t.x, z: t.z })),
  radio: [-16, 2.4, -9.5],
  orbit: [4, 3.5, 22],
})
