import { registerDistrict } from '../active'

// Whole-city Vizag: every OSM building and road in the 17.60-17.90 x 83.05-83.45 grid,
// streamed as 500m tiles. Data (c) OpenStreetMap contributors, ODbL, fetched 2026-12-08.
// Building heights are INFERRED by type unless OSM tags levels/height. Colliders and sea
// blocking are not wired yet (first render proof): walking through walls is a known gap.

const KX = 111320 * Math.cos((17.7 * Math.PI) / 180)
const KZ = 110574
const gx = (lon: number) => (lon - 83.2) * KX
const gz = (lat: number) => -(lat - 17.7) * KZ

// Spawn on the road at Jagadamba Junction.
const SPAWN = { x: gx(83.2999), z: gz(17.7109), face: Math.PI / 2 }

const at = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('at') : null
const atv = at ? at.split(',').map(Number) : null
const spawn = atv && atv.length >= 2 && atv.every(Number.isFinite) ? { x: atv[0], z: atv[1], face: atv[2] ?? SPAWN.face } : SPAWN

registerDistrict({
  id: 'cityvizag',
  bbox: [-16200, 26800, -22400, 11300],
  colliders: [],
  ground: () => 0,
  surface: () => 'asphalt',
  landmarks: [
    { x: SPAWN.x, z: SPAWN.z, r: 400, label: 'JAGADAMBA JUNCTION' },
    { x: gx(83.3167), z: gz(17.7217), r: 300, label: 'SIRIPURAM' },
    { x: gx(83.3228), z: gz(17.7112), r: 300, label: 'RK BEACH ROAD' },
    { x: gx(83.2899), z: gz(17.6868), r: 400, label: 'DWARAKA NAGAR' },
  ],
  area: 'VISAKHAPATNAM',
  spawn,
  portal: { x: spawn.x + 14, z: spawn.z, face: Math.PI },
  arrival: { x: spawn.x + 14, z: spawn.z - 6.5, face: Math.PI },
  spots: {},
  breaks: [],
  trees: [],
  radio: null,
  orbit: [spawn.x, 8, spawn.z - 20],
})

export {}
