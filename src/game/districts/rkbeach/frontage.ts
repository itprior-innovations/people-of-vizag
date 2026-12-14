import { C } from '@/lib/palette'
import type { AABB } from '../../layout'
import { rng } from '../../textures'
import type { SignSpec } from '../../textures'
import { AREAS, BUILDINGS } from './osm'
import raw from './frontage.json'
import signsRaw from './signs.json'

// Beach Road, block by block.
//
// The landward side of Beach Road is what the street actually looks like: a nearly
// continuous row of two- and three-storey buildings sitting 11-16 m back from the
// centreline, most of them small shops with a home above, a few hotels and apartment
// blocks, compound walls and gates between them. OSM has real footprints for only
// part of that row (40 buildings inside 50 m of the road over 2.2 km) and levels for
// 7 of those, so the row is completed here, plot by plot, and every plot that OSM
// knows is used as it is: its own footprint size, its own position, its own name.
//
// What the reference pass added (Google Maps satellite + street-level views of Beach
// Road, used only to judge massing, heights, facade rhythm and where boards hang):
//   - the row is low: two to three floors, with four to six only at the bus station
//     and the cafe stretch; nothing on the frontage is a tower
//   - fronts sit behind a 2-6 m setback, many behind a 1.6 m compound wall with a gate
//   - roughly one plot in five carries a terracotta pitched roof; the rest are flat
//     concrete slabs with a parapet and a stair head
//   - shopfronts are open to the road under a striped awning, board above the lintel
//
// Signboards use the real names OSM carries for these addresses (Barista, Araku
// coffee, Ramyun, Madras Filter Coffee, Mayuri, Food World, Bezaco...), placed at the
// real node position. No imagery is copied from the reference.

type RawReal = {
  s: number
  d: number
  x: number
  z: number
  w: number
  dep: number
  lv: number | null
  n: string | null
  b: string
  shop: string | null
  am: string | null
  tou: string | null
  roof: string | null
}
type RawPoi = { n: string | null; k: string | null; s: number; x: number; z: number; d: number }

const data = raw as unknown as { road: [number, number][]; roadLen: number; real: RawReal[]; pois: RawPoi[] }

/** Beach Road section: two 7.2 m carriageways either side of a 1.6 m raised planted median. */
export const LANE = 7.2
export const MEDIAN = 1.6
export const FOOTPATH = 3.4

export const ROAD_LINE = data.road
export const ROAD_LEN = data.roadLen

/** Point, tangent and landward normal at s metres along Beach Road. */
export function atS(s: number) {
  const p = ROAD_LINE
  const cl = [0]
  for (let i = 1; i < p.length; i++) cl.push(cl[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]))
  const t = Math.max(0, Math.min(ROAD_LEN, s))
  let i = 1
  while (i < p.length - 1 && cl[i] < t) i++
  const f = (t - cl[i - 1]) / Math.max(1e-6, cl[i] - cl[i - 1])
  const x = p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f
  const z = p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f
  const dx = p[i][0] - p[i - 1][0]
  const dz = p[i][1] - p[i - 1][1]
  const L = Math.hypot(dx, dz) || 1
  const tx = dx / L
  const tz = dz / L
  // the sea is on the +Z side of this road, so landward is the (−tz, +tx)… normal that points away from it
  const nx = tz
  const nz = -tx
  return { x, z, tx, tz, nx, nz, rot: Math.atan2(-nx, -nz) }
}

// --- signboards --------------------------------------------------------------

// Telugu on a board is only used where the object is civic and the name is sourced: the temple, the
// two museums, the beach itself and the civic bazar. Nothing here is invented for a shop, and no
// shop name is transliterated: an English board is honest, an invented Telugu one is not.
const TE = {
  'RK Beach': 'ఆర్‌కే బీచ్',
  'Kali Temple': 'కాళీ దేవాలయం',
  Matsyadarshini: 'మత్స్యదర్శిని',
  'GVMC - Eco Bazar': 'ఈకో బజార్',
  'VMRDA Sea Harrier Museum': 'సీ హ్యారియర్ మ్యూజియం',
  'VMDRA Sea King Museum': 'సీ కింగ్ మ్యూజియం',
} as const

const KIND: Record<string, { bg: string; fg: string; sub: string }> = {
  restaurant: { bg: C.SIGN_RED, fg: C.WALL_BUTTER, sub: 'MEALS · BEACH ROAD' },
  fast_food: { bg: C.FLAME, fg: '#FFF6E5', sub: 'FAST FOOD' },
  cafe: { bg: '#1F5A4A', fg: '#FFF6E5', sub: 'COFFEE · CAKES' },
  coffee: { bg: '#1F5A4A', fg: '#FFF6E5', sub: 'FILTER COFFEE' },
  ice_cream: { bg: '#B64E7A', fg: '#FFF6E5', sub: 'ICE CREAM' },
  bank: { bg: '#1F3A5F', fg: '#FFF6E5', sub: 'BANK · ATM' },
  car: { bg: C.BMTC_BLUE, fg: '#FFF6E5', sub: 'SHOWROOM' },
  museum: { bg: '#1F3A5F', fg: '#FFF6E5', sub: 'MUSEUM' },
  information: { bg: '#1F3A5F', fg: '#FFF6E5', sub: 'TOURISM' },
  aquarium: { bg: '#2E6FB7', fg: '#FFF6E5', sub: 'AQUARIUM' },
  hospital: { bg: C.WALL_WHITE, fg: C.SIGN_RED, sub: 'HOSPITAL' },
  supermarket: { bg: C.SIGN_RED, fg: C.WALL_BUTTER, sub: 'PROVISIONS' },
  convenience: { bg: C.AUTO_GREEN, fg: '#FFF6E5', sub: '24 HOURS' },
  place_of_worship: { bg: '#8A4B1F', fg: C.WALL_BUTTER, sub: 'TEMPLE' },
  bus_station: { bg: C.BMTC_BLUE, fg: '#FFF6E5', sub: 'BUS STATION' },
  default: { bg: '#2B3A55', fg: '#FFF6E5', sub: 'BEACH ROAD' },
}

/** Shop categories for the plots OSM has no name for: painted boards, no invented brands. */
const GENERIC: { title: string; kn: string; sub: string; bg: string; fg: string }[] = [
  { title: 'KIRANA', kn: '', sub: 'PROVISIONS · GENERAL STORES', bg: C.SIGN_RED, fg: C.WALL_BUTTER },
  { title: 'TIFFIN', kn: '', sub: 'IDLI · DOSA · POORI', bg: '#1F5A4A', fg: '#FFF6E5' },
  { title: 'MOBILES', kn: '', sub: 'RECHARGE · REPAIRS', bg: C.BMTC_BLUE, fg: '#FFF6E5' },
  { title: 'BAKERY', kn: '', sub: 'BUNS · PUFFS · CAKE', bg: '#B64E7A', fg: '#FFF6E5' },
  { title: 'TAILOR', kn: '', sub: 'STITCHING · ALTERATIONS', bg: '#2B3A55', fg: '#FFF6E5' },
  { title: 'FISH', kn: '', sub: 'FRESH CATCH · DAILY', bg: C.BMTC_BLUE, fg: '#FFF6E5' },
]

function signFor(p: RawPoi, seed: number): SignSpec {
  const name = (p.n ?? '').trim()
  const kind = KIND[p.k ?? ''] ?? KIND.default
  const te = (TE as Record<string, string>)[name]
  const title = name ? name.toUpperCase().slice(0, 26) : 'BEACH ROAD'
  return { title, kn: te, sub: kind.sub, bg: kind.bg, fg: kind.fg }
}

// --- plots -------------------------------------------------------------------

export type FrontagePlot = {
  s: number
  x: number
  z: number
  rot: number
  w: number
  d: number
  floors: number
  wall: string
  trim: string
  accent: string
  stilt: boolean
  balconies: 'alt' | 'all' | 'none'
  tanks: number
  mumty: boolean
  seed: number
  roof: 'flat' | 'tile'
  /** shopfront on the ground floor */
  shop: null | {
    sign: SignSpec
    /** Further names on the same frontage. One building holds three shops more often than one on
     *  this street (PERCOLATOR, temptoys and PUNJABI GRILL are one building), and with a single
     *  board per plot the second and third names were refused outright. They share the frontage,
     *  side by side, which is what the street looks like. */
    more?: SignSpec[]
    awning: boolean
    shutter: 'open' | 'half' | 'closed'
    goods: string[]
    /** real OSM name, when the board carries one */
    real: boolean
  }
  /** Where this plot's storeys came from. Never let an inferred number look like a survey. */
  hsrc?: 'osm_levels' | 'inferred_median5' | 'authored_row'
  /** For an inferred height, the mapped footprints it was read from: floors and distance in metres. */
  hfrom?: { fl: number; d: number }[]
  /** compound wall + gate instead of a shopfront */
  compound: boolean
  /** OSM way this plot came from, when it is a real footprint */
  osm: boolean
  /** a named non-shop place stands here: plain ground floor, no shutter and no shopfront */
  quiet?: boolean
  /** a board with no shop under it: a museum, an aquarium, a temple's street board */
  board?: SignSpec
  /** a plot OSM does not map: deliberately plainer, and never carries a name */
  plain: boolean
}

const WALLS = [
  C.WALL_WHITE,
  C.WALL_WHITE,
  '#E9E4DA',
  C.CONCRETE_WARM,
  C.WALL_BUTTER,
  C.WALL_MINT,
  C.WALL_POWDER,
  C.WALL_SALMON,
  '#DCD3C4',
  '#EFE7D6',
]

/**
 * Ground a mapped place of worship owns. The row must not build over a temple compound: five
 * unnamed OSM footprints sat inside the Kali Temple area, so selecting the temple walked you into
 * the back of a shop block and the temple itself had never been built. The landmark's own building
 * stands there now (rkbeach/World.tsx), and the row leaves the compound alone.
 */
const WORSHIP = (AREAS as { k?: string; p?: [number, number][] }[])
  .filter((a) => a.k === 'place_of_worship' && (a.p?.length ?? 0) > 2)
  .map((a) => a.p as [number, number][])
const inPoly = (x: number, z: number, p: [number, number][]) => {
  let c = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i]
    const [xj, zj] = p[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c
  }
  return c
}
/**
 * Ground a mapped place of worship owns. Testing the centre alone let a plot stand with its middle
 * just outside the compound and its walls across the temple's frontage, which is what put a
 * seventeen-metre building between the road and the Kali shrine: the arrival could not see the
 * temple from anywhere a person can stand. A plot that touches the compound at all is the temple's
 * frontage, and a temple's frontage is a gate, not a shop.
 */
/**
 * Measured precincts from the reality records, in this district's frame. The worship polygon alone
 * left the temple's own frontage buildable: a plot could stand between the compound and the road and
 * block the temple from the pavement. Same bounds as rkbeach/osm.ts.
 */
const PRECINCTS: [number, number, number, number][] = [[-523.4, 99.2, -418.9, 166.0]]

const onWorshipGround = (x: number, z: number, w = 0, dep = 0, rot = 0) => {
  const c = Math.cos(rot)
  const sn = Math.sin(rot)
  const hw = w / 2
  const hd = dep / 2
  const pts: [number, number][] = [[x, z]]
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [1, 0], [0, 1], [-1, 0]] as [number, number][])
    pts.push([x + sx * hw * c - sz * hd * sn, z + sx * hw * sn + sz * hd * c])
  if (PRECINCTS.some(([ax, az, bx, bz]) => pts.some(([px, pz]) => px > ax && px < bx && pz > az && pz < bz))) return true
  return WORSHIP.some((p) => pts.some(([px, pz]) => inPoly(px, pz, p)))
}

const realBuildings = data.real.filter(
  (b) => b.am !== 'shelter' && b.w >= 4.5 && b.dep >= 4 && b.d < 80 && b.w < 46 && b.dep < 34 && !onWorshipGround(b.x, b.z, b.w, b.dep, 0),
)
/**
 * Kinds that actually trade from a shopfront. Everything else - a temple, a hospital, a school, a
 * clinic, a bus station, a museum, a tourist office - gets no board, no shutter and no goods: a
 * roller shutter on a temple is not a small inaccuracy, it is a claim about the place.
 */
const SHOP_KINDS = new Set([
  'bank', 'cafe', 'coffee', 'car', 'craft', 'fast_food', 'ice_cream', 'restaurant', 'food_court',
  'shop', 'bakery', 'supermarket', 'convenience', 'clothes', 'pharmacy', 'department_store', 'mall',
  'kiosk', 'gift', 'bookshop', 'electronics', 'mobile_phone', 'jewelry', 'hardware', 'butcher',
  'greengrocer', 'fuel', 'travel_agency',
])
const tradesFromShop = (p: RawPoi) => !!p.k && SHOP_KINDS.has(p.k)

const namedPois = data.pois.filter((p) => p.n && p.k && p.k !== 'artwork' && p.k !== 'attraction' && tradesFromShop(p))
/** Named places that are not shops: they keep their ground floor plain rather than shuttered. */
const landmarkPois = data.pois.filter((p) => p.n && p.k && !tradesFromShop(p) && p.k !== 'artwork')

/** Real OSM footprints that become detailed plots, so the flat extrusion skips them. */
export const FRONTAGE_OSM = new Set<number>()
for (const [i, b] of BUILDINGS.entries()) {
  const cx = (b.bb[0] + b.bb[1]) / 2
  const cz = (b.bb[2] + b.bb[3]) / 2
  // A footprint the row models as a plot must not also be extruded flat: the extrusion stands a few
  // metres in front of the modelled frontage and the camera reads a plain wall where the shopfront
  // is. Measured at the Matsyadarshini block: a white plain surface 12.78 m from the camera with the
  // plot's own kit geometry behind it at 15.9 m. The centroid test alone misses a footprint that
  // straddles a plot, so a plot centre inside the footprint's box counts too.
  const straddles = realBuildings.some((r) => r.x >= b.bb[0] && r.x <= b.bb[1] && r.z >= b.bb[2] && r.z <= b.bb[3])
  if (straddles || realBuildings.some((r) => Math.hypot(r.x - cx, r.z - cz) < 4)) FRONTAGE_OSM.add(i)
}

/** Muted, unpainted concrete: the plots OSM does not map are deliberately plainer than the mapped ones. */
const PLAIN = ['#DCD7CB', '#D3CEC2', '#E2DDD1', '#CFC9BC', '#D8D2C6']

/** Deterministic 0..1 from a station along the road, so a plot's height never depends on iteration order. */
function hash01(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

/**
 * Storeys for a plot with no level tag: the nearest OSM footprint the heights line covers, and the
 * district median when that footprint is too far to mean anything. One height system, not a second
 * one: this row used to invent its own storeys from a hash of the station along the road, so the
 * blocks a player sees first had heights nothing else in the city agreed with.
 */
const HEIGHT_POINTS = BUILDINGS.map((b) => ({
  x: (b.bb[0] + b.bb[1]) / 2,
  z: (b.bb[2] + b.bb[3]) / 2,
  fl: Math.max(1, Math.min(12, Math.round(b.h / 3.2))),
}))
const MEDIAN_STOREYS = (() => {
  const v = HEIGHT_POINTS.map((p) => p.fl).sort((a, b) => a - b)
  return v[Math.floor(v.length / 2)] ?? 4
})()
/**
 * Storeys for a plot with no level tag, from the heights line: the median of the five nearest
 * covered OSM footprints, so the number moves along the row with the buildings around it instead of
 * jumping to one district-wide value. One height system, not a second one: this row used to invent
 * storeys from a hash of the station along the road, so the blocks a player sees first had heights
 * nothing else in the city agreed with.
 *
 * `recent` holds the two plots before this one: three identical blocks in a row is the uniform
 * roofline this row was built to avoid, so a plot that would repeat both takes the next value the
 * neighbourhood offers.
 */
function storeysNear(x: number, z: number, recent: number[] = []): number {
  const near = HEIGHT_POINTS.map((p) => ({ d: (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z), fl: p.fl }))
    .sort((m, n) => m.d - n.d)
    .slice(0, 5)
    .map((c) => c.fl)
    .sort((m, n) => m - n)
  if (!near.length) return MEDIAN_STOREYS
  const med = near[Math.floor(near.length / 2)]
  if (!recent.includes(med)) return med
  const other = near.find((f) => f !== med)
  return other ?? (med < 8 ? med + 1 : med - 1)
}

function build(): FrontagePlot[] {
  const out: FrontagePlot[] = []
  const used = new Set<RawPoi>()
  let seed = 9001
  let s = 4
  const reals = [...realBuildings].sort((a, b) => a.s - b.s)
  const frontRow = reals.filter((b) => b.d < 30)
  const backRow = reals.filter((b) => b.d >= 30)
  let ri = 0
  const recentFloors: number[] = []
  const inBounds = (x: number, z: number) => Math.abs(x) < 600 && Math.abs(z) < 430

  const realPlot = (b: RawReal, front: boolean): FrontagePlot | null => {
    if (!inBounds(b.x, b.z)) return null
    const p = atS(b.s)
    const r = rng(seed++)
    const w = Math.max(5, Math.min(30, b.w))
    const d = Math.max(7, Math.min(26, b.dep))
    const floors = b.lv ? Math.max(1, Math.min(9, b.lv)) : storeysNear(b.x, b.z, recentFloors)
    const hfrom = b.lv
      ? undefined
      : HEIGHT_POINTS.map((q) => ({ fl: q.fl, d: +Math.hypot(q.x - b.x, q.z - b.z).toFixed(1) }))
          .sort((m, n) => m.d - n.d)
          .slice(0, 5)
    recentFloors.push(floors)
    if (recentFloors.length > 3) recentFloors.shift()
    const poi = front ? namedPois.find((q) => !used.has(q) && Math.abs(q.s - b.s) < Math.max(7, w / 2) && q.d < 46) : undefined
    if (poi) used.add(poi)
    return {
      s: b.s,
      x: b.x,
      z: b.z,
      rot: p.rot,
      w,
      d,
      floors,
      hsrc: b.lv ? 'osm_levels' : 'inferred_median5',
      hfrom,
      // A named building used to be forced to one cream, so every named block on the row matched.
      wall: WALLS[Math.floor(hash01(b.s + 41.7) * WALLS.length)],
      trim: C.WALL_WHITE,
      accent: r() < 0.5 ? C.TERRACOTTA : C.WALL_BUTTER,
      stilt: floors >= 4 && r() < 0.4,
      balconies: r() < 0.45 ? 'all' : r() < 0.75 ? 'alt' : 'none',
      tanks: 1 + Math.floor(r() * 2),
      mumty: true,
      seed: seed * 7 + 13,
      roof: b.roof === 'gabled' || r() < 0.14 ? 'tile' : 'flat',
      shop: poi
        ? { sign: signFor(poi, seed), awning: r() < 0.7, shutter: r() < 0.6 ? 'open' : r() < 0.85 ? 'half' : 'closed', goods: goods(r), real: true }
        : r() < 0.5
          ? { sign: generic(r), awning: r() < 0.6, shutter: r() < 0.7 ? 'open' : 'half', goods: goods(r), real: false }
          : null,
      compound: false,
      osm: true,
      plain: false,
    }
  }

  while (s < ROAD_LEN - 4) {
    const r = rng(seed++)
    // a mapped footprint on the front line, at its own position and size
    if (ri < frontRow.length && frontRow[ri].s <= s + 2.5) {
      const b = frontRow[ri++]
      const p = realPlot(b, true)
      if (p) out.push(p)
      s = Math.max(s, b.s + (p ? p.w : 10) + 1.2)
      continue
    }
    // the row between mapped buildings: plainer, and further back from the kerb
    const w = 7 + Math.floor(r() * 8) + (r() < 0.2 ? 6 : 0)
    const d = 10 + Math.floor(r() * 7)
    const setback = 13 + r() * 4.5 // front face, measured from the road centreline
    const p = atS(s + w / 2)
    const off = setback + d / 2
    const x = p.x + p.nx * off
    const z = p.z + p.nz * off
    if (inBounds(x, z)) {
      out.push({
        s: s + w / 2,
        x,
        z,
        rot: p.rot,
        w,
        d,
        floors: (() => {
          const f = storeysNear(x, z, recentFloors)
          recentFloors.push(f)
          if (recentFloors.length > 3) recentFloors.shift()
          return f
        })(),
        hsrc: 'authored_row' as const,
        wall: PLAIN[Math.floor(r() * PLAIN.length)],
        trim: C.WALL_WHITE,
        accent: C.CONCRETE_AGED,
        stilt: false,
        balconies: 'none',
        tanks: 1 + Math.floor(r() * 2),
        mumty: r() < 0.6,
        seed: seed * 7 + 13,
        roof: 'flat',
        // a completed plot may carry an unnamed shopfront; it may never carry a named business,
        // because we do not know where that business actually is. Drawn from its own stream so the
        // row's plot positions stay exactly as they were.
        shop: (() => {
          const rs = rng(Math.round((s + w / 2) * 977) + 13)
          if (rs() >= 0.55) return null
          return { sign: generic(rs), awning: rs() < 0.3, shutter: rs() < 0.5 ? 'open' : rs() < 0.8 ? 'half' : 'closed', goods: goods(rs), real: false }
        })(),
        compound: false,
        osm: false,
        plain: true,
      })
    }
    s += w + 0.9 + r() * 1.8
  }

  // mapped buildings behind the front line: real heights, real footprints, no invented board
  for (const b of backRow) {
    const p = realPlot(b, false)
    if (p) out.push(p)
  }

  // named POIs OSM puts between the plots still get their board on the nearest mapped frontage
  for (const poi of namedPois) {
    if (used.has(poi)) continue
    let best: FrontagePlot | null = null
    let bd = 1e9
    for (const p of out) {
      if (p.plain) continue
      const dd = Math.abs(p.s - poi.s)
      if (dd < bd) {
        bd = dd
        best = p
      }
    }
    // a named business takes the slot from an unnamed one: the plot is mapped and the
    // business is within 14 m of where OSM puts it, so the name is honest there
    if (best && bd < 14 && (!best.shop || !best.shop.real)) {
      best.shop = { sign: signFor(poi, 7), awning: true, shutter: 'open', goods: goods(rng(31)), real: true }
      used.add(poi)
    }
  }

  // a temple, a hospital, a school: the nearest mapped plot gives up any unnamed shopfront and
  // keeps its ground floor plain. A named business at that address keeps its board.
  for (const poi of landmarkPois) {
    let best: FrontagePlot | null = null
    let bd = 1e9
    for (const p of out) {
      if (p.plain) continue
      const dd = Math.abs(p.s - poi.s)
      if (dd < bd) {
        bd = dd
        best = p
      }
    }
    if (best && bd < 14 && (!best.shop || !best.shop.real)) {
      best.shop = null
      best.quiet = true
    }
  }
  return out
}

function goods(r: () => number): string[] {
  const pal = [C.WALL_BUTTER, C.WALL_WHITE, C.SIGN_RED, C.AUTO_GREEN, C.BMTC_BLUE, C.FLAME, C.KERB_YELLOW, '#7A5A38']
  return [pal[Math.floor(r() * pal.length)], pal[Math.floor(r() * pal.length)], pal[Math.floor(r() * pal.length)], pal[Math.floor(r() * pal.length)]]
}

function generic(r: () => number): SignSpec {
  const g = GENERIC[Math.floor(r() * GENERIC.length)]
  return { title: g.title, kn: g.kn, sub: g.sub, bg: g.bg, fg: g.fg }
}

const BUILT = build()
const ROW_REAL = BUILT.filter((p) => !p.plain)
/** A point in a plot's own frame, so overlap is tested on the rotated rectangle, not its box. */
function inPlot(p: FrontagePlot, x: number, z: number): boolean {
  const c = Math.cos(-p.rot)
  const sn = Math.sin(-p.rot)
  const dx = x - p.x
  const dz = z - p.z
  const lx = dx * c + dz * sn
  const lz = -dx * sn + dz * c
  return Math.abs(lx) <= p.w / 2 && Math.abs(lz) <= p.d / 2
}
const ROW = BUILT.filter((p) => !onWorshipGround(p.x, p.z, p.w, p.d, p.rot))
  // A filled plot may not stand in front of a real footprint. The filler walks the row by station and
  // knows nothing about the OSM footprints behind it, so it laid an 18 by 11 plain block across the
  // Matsyadarshini footprint: the modelled frontage was there and the camera saw the plain box in
  // front of it, which read as "this building has no ground floor". The real footprint wins and the
  // overlapping filler is dropped, so the row keeps one plot per place.
  .filter((p) => {
    if (!p.plain) return true
    return !ROW_REAL.some(
      (r) =>
        inPlot(r, p.x, p.z) ||
        inPlot(p, r.x, r.z) ||
        inPlot(r, p.x + p.w / 2, p.z) ||
        inPlot(r, p.x - p.w / 2, p.z) ||
        inPlot(r, p.x, p.z + p.d / 2) ||
        inPlot(r, p.x, p.z - p.d / 2),
    )
  })

// --- boards, from the signage file -------------------------------------------
//
// signs.json is the corridor's signage, not a guess: every named place OSM or Overture puts within
// 60 m of Beach Road, its chainage along the road, which side it is on, and the board colour for its
// category. A board goes on the plot nearest that chainage, so a name sits where the map puts it and
// not wherever the row happened to fall. Boards whose place has a real footprint claim their plot
// first; the rest take the nearest plot still free, and a plot with no name of its own keeps the
// painted category board it already had.
type RawSign = {
  id: string
  name: string | null
  name_te: string | null
  group: string
  chainage_m: number
  offset_m: number
  side: string
  building_i: number | null
  in_render: boolean
  segment: string
  board: { bg: string; text: string }
  /** 'building' when the dataset anchored this board to a mapped footprint, 'kerb_plane' when not. */
  board_anchor?: string
  /** Unit vector in district metres from the board toward the nearest point on the road centreline. */
  board_faces?: number[]
  /** How board_faces was derived. Kept with the value so a facing is never a bare number. */
  board_facing_basis?: string
  board_offset_m?: number
  board_offset_basis?: string
  verified?: boolean
}

const GROUP_WORD: Record<string, string> = {
  food: 'FOOD',
  shopping: 'SHOPPING',
  health: 'HEALTH',
  services: 'SERVICES',
  leisure: 'LEISURE',
  stay: 'STAY',
  finance: 'FINANCE',
  education: 'EDUCATION',
  worship: 'WORSHIP',
  transport: 'TRANSPORT',
}

const DEBUG_ANCHOR: { name: string | null; s: number; hit: number | null }[] | null =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('boarddebug') ? [] : null

export const BOARD_REPORT = (() => {
  const signs = (signsRaw as { signs: RawSign[] }).signs.filter((g) => g.name)
  // A board the dataset anchored to a building is allocated before any free-standing one, so a shop
  // cannot lose its own frontage to a kerb-plane sign that happened to sort earlier; then a place
  // with a footprint, then the rest in road order.
  const rank = (g: RawSign) => (g.board_anchor === 'building' ? 2 : 0) + (g.in_render ? 1 : 0)
  signs.sort((a, b) => rank(b) - rank(a) || a.chainage_m - b.chainage_m)
  // A plot can carry more than one board: the frontage is split between them. Three is the cap,
  // because a fourth name on one shopfront stops being a row of shops and becomes a list.
  const MAX_BOARDS_PER_PLOT = 3
  // A board that names a business makes the plot a shopfront, whatever the plot builder marked it.
  // Three names over a blank wall is a wall with signs on it, not three shops, and the frame showed
  // exactly that. Civic boards (a temple's street board, a museum) keep the quiet ground floor.
  const BUSINESS_GROUPS = new Set(['food', 'shopping', 'health', 'services', 'stay', 'finance', 'education'])
  const taken = new Map<FrontagePlot, number>()
  const free = (p: FrontagePlot) => (taken.get(p) ?? 0) < MAX_BOARDS_PER_PLOT
  const placedNames = new Set<string>()
  let placed = 0
  const kali: { name: string; s: number; landed: boolean }[] = []
  for (const g of signs) {
    const isKali = g.segment === 'kali-kursura'
    let best: FrontagePlot | null = null
    let bd = 1e9
    // A board the dataset anchored to a building hangs on THAT building's plot, not on whichever
    // plot happens to be nearest and free. The plots built from real footprints stand at their own
    // footprint's chainage, so an anchored sign matches its plot to within a metre; without this a
    // shop's board could land two doors down because a neighbour's sign got there first.
    if (g.board_anchor === 'building') {
      for (const p of ROW) {
        if (!free(p) || !p.osm) continue
        // 6 m, not 1.5: the sign's chainage is where the board is, the plot's is the building's
        // centroid, which sits half the building's depth inland. Cafe Coffee Day measured 3.3 m
        // apart and was being refused as "no footprint". Plots are 9 to 15 m apart, so 6 m still
        // picks the right building rather than a neighbour.
        const dd = Math.abs(p.s - g.chainage_m)
        if (dd <= 6 && dd < bd) {
          bd = dd
          best = p
        }
      }
      if (DEBUG_ANCHOR) DEBUG_ANCHOR.push({ name: g.name, s: g.chainage_m, hit: best ? +bd.toFixed(2) : null })
    }
    if (!best) {
      for (const p of ROW) {
        if (!free(p)) continue
        const dd = Math.abs(p.s - g.chainage_m)
        if (dd < bd) {
          bd = dd
          best = p
        }
      }
    }
    const reach = g.offset_m < 34 ? 16 : 26
    const ok = !!best && bd <= reach
    if (isKali) kali.push({ name: g.name!, s: g.chainage_m, landed: ok })
    if (!ok || !best) continue
    taken.set(best, (taken.get(best) ?? 0) + 1)
    placedNames.add(g.name!)
    placed++
    const spec = {
      title: g.name!.toUpperCase().slice(0, 26),
      kn: g.name_te ?? undefined,
      sub: GROUP_WORD[g.group] ?? 'BEACH ROAD',
      bg: g.board.bg,
      fg: g.board.text,
      // Which facing this board actually uses, and why. board_faces in the file points from the sign
      // toward the road centreline; a board bolted to a shopfront must face out from that shop, so a
      // mounted board takes the plot's own frontage normal and board_faces is deliberately unused.
      // Recorded per board so the unused field does not read as dead data to the next person.
      facing: 'building_normal' as const,
      facingWhy:
        'mounted on this plot, so it faces out from the building; board_faces points at the road centreline from the sign and is not used for mounted boards',
    }
    // A temple, a museum, an aquarium: the board hangs on the plot but there is no shop under it.
    // What it may not be is a blank wall. Every plot that carries a name on this street gets a
    // street-level frontage - piers, lintel, glazing, a door and a step - because RK Beach is a
    // continuous run of entrances and signage at eye level, and a facade of windows straight down to
    // the pavement is a building that was never modelled as somewhere you can walk into.
    const business = BUSINESS_GROUPS.has(g.group)
    if (best.shop) {
      // The plot already has a name: this one takes a slot beside it rather than replacing it.
      ;(best.shop.more ??= []).push(spec)
    } else {
      best.shop = { sign: spec, awning: false, shutter: 'half', goods: [], real: true }
    }
    if (business || (best.shop.more?.length ?? 0) > 0) {
      best.quiet = false
      best.shop.awning = true
      best.shop.shutter = 'open'
      if (!best.shop.goods.length) best.shop.goods = goods(rng(Math.round(g.chainage_m * 31) + 7))
    }
  }
  const out = {
    signs: signs.length,
    placed,
    // 96 of 96 today are mounted, so board_faces is unused everywhere. If a free-standing board is
    // ever added it takes board_faces and shows up in the second count instead.
    facingUsed: { building_normal: placed, board_faces: 0 },
    kali: kali.length,
    kaliLanded: kali.filter((k) => k.landed).length,
    kaliMissing: kali.filter((k) => !k.landed).map((k) => k.name),
    // every sign that found no plot, with how far its chainage sat from the nearest free plot, so the
    // reason is measured: a plot row too thin, or too few plots for the names competing for them.
    unplaced: signs
      .filter((g) => !placedNames.has(g.name!))
      .map((g) => {
        let near = Infinity
        for (const p of ROW) if (free(p)) near = Math.min(near, Math.abs(p.s - g.chainage_m))
        return { name: g.name!, seg: g.segment, s: +g.chainage_m.toFixed(1), free_plot_m: Number.isFinite(near) ? +near.toFixed(1) : null }
      }),
    // How many names hang on a modelled shopfront, and how many on a blank wall. This is the number
    // that decides whether a board can become a place: a name on a wall with no ground floor is
    // decoration, whatever the list says.
    onShopfront: ROW.filter((p) => p.shop).length,
    boardsOnShopfront: ROW.reduce((n, p) => n + (p.shop ? 1 + (p.shop.more?.length ?? 0) : 0), 0),
    boardsOnBareWall: ROW.filter((p) => !p.shop && p.board).length,
    // Every plot's own answer, so a frame can be checked against the plot it shows instead of
    // against an inference: which plots have a shopfront, which carry a name, and which are plain.
    plotDump: ROW.map((p) => ({
      s: +p.s.toFixed(1),
      x: +p.x.toFixed(1),
      z: +p.z.toFixed(1),
      w: +p.w.toFixed(1),
      d: +p.d.toFixed(1),
      shop: !!p.shop,
      quiet: !!p.quiet,
      plain: !!p.plain,
      osm: !!p.osm,
      board: p.board?.title ?? p.shop?.sign?.title ?? null,
      boards: p.shop ? [p.shop.sign.title, ...(p.shop.more ?? []).map((m) => m.title)] : p.board ? [p.board.title] : [],
    })),
    plots: ROW.map((p) => +p.s.toFixed(1)).sort((a, b) => a - b),
    plotsOsm: ROW.filter((p) => p.osm).map((p) => +p.s.toFixed(1)).sort((a, b) => a - b),
    anchorDebug: DEBUG_ANCHOR,
  }
  if (typeof window !== 'undefined') (window as unknown as { __boards?: unknown }).__boards = out
  return out
})()

/**
 * Heights now come from the footprints around each plot, and two neighbouring plots can share the
 * same neighbourhood. Walk the row in road order and lift a fourth block that would repeat the
 * three before it, so the row keeps the pipeline rule: never more than three identical storeys.
 */
const road = [...ROW].sort((m, n) => m.s - n.s)
for (let pass = 0; pass < 6; pass++) {
  let changed = false
  for (let i = 3; i < road.length; i++) {
    const f = road[i].floors
    if (road[i - 1].floors === f && road[i - 2].floors === f && road[i - 3].floors === f) {
      road[i].floors = f < 9 ? f + 1 : f - 1
      changed = true
    }
  }
  if (!changed) break
}
export const FRONTAGE: FrontagePlot[] = ROW

/**
 * Where every storey on the frontage came from, as it finally stands after the run-breaking pass.
 * The row is 99 plots: 9 carry an OSM levels tag, 23 take the median of the five nearest mapped
 * footprints, 67 are authored completions. That is a method, not a survey, so it is recorded here
 * with the neighbours each number was read from and stays with the data: a later pass replaces an
 * inferred height rather than trusting it. QA: ?comp=1 exposes this as window.__heights.
 */
export type HeightAudit = {
  s: number
  x: number
  z: number
  name: string | null
  floors: number
  source: FrontagePlot['hsrc']
  from: { fl: number; d: number }[] | null
  storey_m: number
  height_m: number
}
export const HEIGHT_AUDIT: HeightAudit[] = [...FRONTAGE]
  .sort((m, n) => m.s - n.s)
  .map((p) => ({
    s: +p.s.toFixed(1),
    x: +p.x.toFixed(1),
    z: +p.z.toFixed(1),
    name: p.shop?.sign?.title ?? null,
    floors: p.floors,
    source: p.hsrc ?? 'authored_row',
    from: p.hfrom ?? null,
    storey_m: 3.2,
    height_m: +(p.floors * 3.2).toFixed(1),
  }))

/** Footprints of the authored plots, so you cannot walk through the frontage row. */
export const FRONTAGE_COLLIDERS: AABB[] = FRONTAGE.map((p) => {
  const c = Math.cos(p.rot)
  const sn = Math.sin(p.rot)
  const hw = p.w / 2 - 0.35
  const hd = p.d / 2 - 0.35
  const xs: number[] = []
  const zs: number[] = []
  for (const [lx, lz] of [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ]) {
    xs.push(p.x + lx * c + lz * sn)
    zs.push(p.z - lx * sn + lz * c)
  }
  return { min: [Math.min(...xs), 0, Math.min(...zs)], max: [Math.max(...xs), 30, Math.max(...zs)] }
})

// The bus bay back panel and the signal mast stand on the seaward footpath, so a player
// walking the promenade goes round them. The canopy itself stays open to walk under.
for (const [s, hw, hd, lz, off2] of [
  [508, 7.0, 0.35, -1.42, -(MEDIAN / 2 + LANE + FOOTPATH / 2 + 0.6)],
  [531, 0.85, 0.85, 0, -(MEDIAN / 2 + LANE + 1.0)],
] as const) {
  const a = atS(s)
  const cx0 = a.x + a.nx * off2
  const cz0 = a.z + a.nz * off2
  const c = Math.cos(a.rot)
  const sn = Math.sin(a.rot)
  const cx = cx0 + lz * sn
  const cz = cz0 + lz * c
  const xs: number[] = []
  const zs: number[] = []
  for (const [lx, lzz] of [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ]) {
    xs.push(cx + lx * c + lzz * sn)
    zs.push(cz - lx * sn + lzz * c)
  }
  FRONTAGE_COLLIDERS.push({ min: [Math.min(...xs), 0, Math.min(...zs)], max: [Math.max(...xs), 6.5, Math.max(...zs)] })
}
