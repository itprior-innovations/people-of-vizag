import { C } from '@/lib/palette'
import { BASE, type AABB, type BuildingSpec, type ShopSpec, type TreeSpec } from '../../layout'
import { portalColliders } from '../koramangala'

// RK Beach / Beach Road, Visakhapatnam — the seafront district.
// Beach Road runs along X. North (−Z): shop row + city blocks.
// South (+Z): promenade, then sand, then the Bay of Bengal.
//
//   |z| < ROAD            asphalt (Beach Road)
//   ROAD..PROM_END        the promenade (pavers)
//   PROM_END..SHORE       sand
//   z > SHORE             the sea (visual only, outside BOUNDS)

export const ROAD = 7 // outer kerb of Beach Road (|z|)
export const PROM_END = 16 // promenade meets sand
export const SHORE = 46 // sand meets sea (also the walk bound)

export const RK_PORTAL = { x: -32, z: 11.5, face: Math.PI } // faces Beach Road

export const SUBMARINE = { x: 16, z: 28, len: 24, r: 2.3 }

export const RK_SHOPS: ShopSpec[] = [
  {
    x: -20,
    floors: 2,
    wall: C.WALL_MINT,
    sign: { title: 'ARAKU COFFEE HOUSE', kn: 'అరకు కాఫీ', sub: 'ARAKU BEANS · FILTER COFFEE', bg: '#1F5A4A', fg: '#FFF6E5' },
    shutter: 'open',
    goods: ['#7A5A38', C.WALL_WHITE, C.WALL_BUTTER, '#1F5A4A'],
    balcony: true,
    seed: 501,
  },
  {
    x: -13,
    floors: 2,
    wall: C.WALL_BUTTER,
    sign: { title: 'BAMBOO CHICKEN', kn: 'బాంబూ చికెన్', sub: 'ARAKU STYLE · WOOD FIRE', bg: C.AUTO_GREEN, fg: '#FFF6E5' },
    shutter: 'open',
    goods: [C.AUTO_GREEN, C.FLAME, C.WALL_BUTTER, C.WALL_WHITE],
    balcony: false,
    seed: 502,
  },
  {
    x: -6,
    floors: 3,
    wall: C.WALL_POWDER,
    sign: { title: 'PUNUGULU POINT', kn: 'పునుగులు పాయింట్', sub: 'PUNUGULU · BAJJI · MIRCHI', bg: C.SIGN_RED, fg: C.WALL_BUTTER },
    shutter: 'half',
    goods: [C.KERB_YELLOW, C.FLAME, C.WALL_PINK, C.WALL_WHITE],
    balcony: true,
    seed: 503,
  },
  {
    x: 1,
    floors: 2,
    wall: C.WALL_SALMON,
    sign: { title: 'VIZAG SURF & SAIL', kn: 'వైజాగ్ సర్ఫ్', sub: 'BOARDS · BOAT RIDES · BEACH GEAR', bg: C.BMTC_BLUE, fg: '#FFF6E5' },
    shutter: 'open',
    goods: [C.BMTC_BLUE, C.KERB_YELLOW, C.WALL_WHITE, C.FLAME],
    balcony: false,
    seed: 504,
  },
]
export const RK_SHOP_Z = -13

const H = Math.PI / 2
/** City blocks behind the shop row, facing the sea. */
export const RK_FILLERS: BuildingSpec[] = [
  { x: -30, z: -26, rot: 0, w: 12, d: 11, floors: 4, wall: C.WALL_SALMON, accent: C.WALL_WHITE, stilt: true, seed: 511 },
  { x: -14, z: -27, rot: 0, w: 11, d: 10, floors: 3, wall: C.WALL_MINT, accent: C.TERRACOTTA, tanks: 2, balconies: 'all', seed: 512 },
  { x: 10, z: -26, rot: 0, w: 12, d: 11, floors: 5, wall: C.WALL_POWDER, accent: C.WALL_WHITE, balconies: 'alt', seed: 513 },
  { x: 26, z: -27, rot: 0, w: 10, d: 9, floors: 3, wall: C.WALL_BUTTER, accent: C.TERRACOTTA, tanks: 1, seed: 514 },
  { x: 40, z: -25, rot: 0, w: 10, d: 10, floors: 4, wall: C.WALL_PINK, accent: C.WALL_WHITE, stilt: true, seed: 515 },
  { x: -42, z: -25, rot: 0, w: 9, d: 9, floors: 3, wall: C.WALL_WHITE, accent: C.BMTC_BLUE, seed: 516 },
]

/** Palms along the promenade and a cluster on the sand. */
export const RK_PALMS: { x: number; z: number; s: number; seed: number }[] = [
  ...[-44, -36, -24, -16, -8, 0, 8, 16, 24, 32, 40].map((x, i) => ({ x, z: 8.6, s: 1 + (i % 3) * 0.08, seed: 601 + i })),
  { x: -22, z: 20, s: 0.9, seed: 621 },
  { x: -27, z: 23, s: 1.05, seed: 622 },
  { x: -18, z: 24, s: 0.85, seed: 623 },
  { x: 36, z: 20, s: 0.95, seed: 624 },
]

/** Benches on the promenade, facing the sea. */
export const RK_BENCHES: { x: number; z: number }[] = [
  { x: -12, z: 14.6 },
  { x: 6, z: 14.6 },
  { x: 24, z: 14.6 },
]

/** Promenade railing along the sand edge, with two beach-access gaps. */
export const RAIL_GAPS: [number, number][] = [
  [-14, -9],
  [8, 13],
]
export const RAIL_Z = PROM_END

export function rkGround(x: number, z: number) {
  if (Math.abs(z) < ROAD) return 0
  return BASE
}

// --- colliders ---------------------------------------------------------------

export const rkColliders: AABB[] = []
const box = (x0: number, x1: number, z0: number, z1: number, y0 = 0, y1 = 30) =>
  rkColliders.push({ min: [Math.min(x0, x1), y0, Math.min(z0, z1)], max: [Math.max(x0, x1), y1, Math.max(z0, z1)] })
function footprint(cx: number, cz: number, w: number, d: number, rot: number) {
  const swap = Math.abs(Math.sin(rot)) > 0.5
  const hx = (swap ? d : w) / 2
  const hz = (swap ? w : d) / 2
  box(cx - hx, cx + hx, cz - hz, cz + hz)
}

// shops (same collision pattern as the HSR row)
for (const s of RK_SHOPS) {
  box(s.x - 3, s.x + 3, RK_SHOP_Z - 4, RK_SHOP_Z + 1)
  box(s.x - 3, s.x - 2.4, RK_SHOP_Z + 1, RK_SHOP_Z + 4)
  box(s.x + 2.4, s.x + 3, RK_SHOP_Z + 1, RK_SHOP_Z + 4)
  box(s.x - 2, s.x + 2, RK_SHOP_Z + 2.9, RK_SHOP_Z + 3.6, 0, 1.1)
  box(s.x - 3, s.x + 3, RK_SHOP_Z - 4, RK_SHOP_Z + 4, 2.8, 14)
}
for (const b of RK_FILLERS) footprint(b.x, b.z, b.w, b.d, b.rot)

// the submarine: hull + its museum sign posts
box(SUBMARINE.x - SUBMARINE.len / 2 - 0.4, SUBMARINE.x + SUBMARINE.len / 2 + 0.4, SUBMARINE.z - SUBMARINE.r - 0.5, SUBMARINE.z + SUBMARINE.r + 0.5)
box(SUBMARINE.x - 9.2, SUBMARINE.x - 6.8, SUBMARINE.z - 6.2, SUBMARINE.z - 5.8, 0, 2.2)

// palms
for (const t of RK_PALMS) box(t.x - 0.28, t.x + 0.28, t.z - 0.28, t.z + 0.28, 0, 4)

// benches
for (const b of RK_BENCHES) box(b.x - 0.9, b.x + 0.9, b.z - 0.4, b.z + 0.4, 0, 1)

// promenade railing with the two gaps
{
  let start = -60
  for (const [g0, g1] of RAIL_GAPS) {
    box(start, g0, RAIL_Z - 0.12, RAIL_Z + 0.12, 0, 1.1)
    start = g1
  }
  box(start, 60, RAIL_Z - 0.12, RAIL_Z + 0.12, 0, 1.1)
}

rkColliders.push(...portalColliders(RK_PORTAL.x, RK_PORTAL.z, RK_PORTAL.face))
