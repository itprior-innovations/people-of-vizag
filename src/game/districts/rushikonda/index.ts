import { registerDistrict } from '../active'
import { buildData, type Raw } from '../osmkit/data'
import { portalColliders } from '../koramangala'
import raw from './osm.json'

// Rushikonda, Visakhapatnam, from OpenStreetMap (ODbL, (c) OpenStreetMap contributors), fetched 2026-12-07.
// Building heights are INFERRED unless OSM tags levels/height. No shop or landmark names are asserted yet.
export const RUSH = buildData(raw as unknown as Raw)
const [sx, sz] = RUSH.spawn
export const RUSH_PORTAL = { x: sx + 14, z: sz, face: Math.PI }
const ARR = { x: RUSH_PORTAL.x, z: RUSH_PORTAL.z - 6.5, face: Math.PI }
const at = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('at') : null // QA: ?at=x,z,face
const atv = at ? at.split(',').map(Number) : null
const SPAWN = atv && atv.length >= 2 && atv.every(Number.isFinite) ? { x: atv[0], z: atv[1], face: atv[2] ?? 0 } : { x: sx, z: sz + 6, face: 0 }
const cols = [...RUSH.colliders, ...portalColliders(RUSH_PORTAL.x, RUSH_PORTAL.z, RUSH_PORTAL.face)]
const slot = (dx: number, dz: number): [number, number, number] => [SPAWN.x + dx, SPAWN.z + dz, 0]

registerDistrict({
  id: 'rushikonda',
  colliders: cols,
  ground: () => 0,
  blocked: (x, z) => RUSH.isSea(x, z),
  surface: (x, z) => RUSH.surface(x, z),
  landmarks: [
    { x: RUSH_PORTAL.x, z: RUSH_PORTAL.z, r: 8, label: 'PORTAL PLAZA' },
    { x: SPAWN.x, z: SPAWN.z, r: 500, label: 'RUSHIKONDA' },
  ],
  area: 'RUSHIKONDA',
  spawn: SPAWN,
  portal: RUSH_PORTAL,
  arrival: ARR,
  spots: {
    'rush-road': { label: 'RUSHIKONDA ROAD', blurb: 'Near the beach', slots: [slot(4, 2), slot(9, 0), slot(-5, 4)] },
  },
  breaks: [],
  trees: [],
  radio: null,
  orbit: [SPAWN.x, 8, SPAWN.z - 20],
})
