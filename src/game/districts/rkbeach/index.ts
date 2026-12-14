import { registerDistrict } from '../active'
import { coastZ, ARRIVAL, PALMS, PORTAL, SPAWN, SUB, OSM_ZONE, osmColliders, POIS, ROADS } from './osm'
import { FRONTAGE, ROAD_LINE } from './frontage'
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
/** Distance from a point to the Beach Road centreline, in metres. */
function roadDistance(x: number, z: number) {
  let best = Infinity
  for (let i = 1; i < ROAD_LINE.length; i++) {
    const [x0, z0] = ROAD_LINE[i - 1]
    const [x1, z1] = ROAD_LINE[i]
    const dx = x1 - x0
    const dz = z1 - z0
    const L2 = dx * dx + dz * dz
    const t = L2 ? Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / L2)) : 0
    const d = Math.hypot(x0 + t * dx - x, z0 + t * dz - z)
    if (d < best) best = d
  }
  return best
}

/** Kinds of mapped way that are streets a person can stand on, as opposed to a footway or a cycleway. */
const STREET_KINDS = new Set(['primary', 'primary_link', 'secondary', 'tertiary', 'tertiary_link', 'residential', 'unclassified'])

/**
 * Distance from a point to the nearest mapped street that is actually a street. `laneClearance` below
 * measures every way, footways and cycleways included, which is right for "is this on the network" and
 * wrong for "is this somewhere to stand": Ibaco's door is on Pandurangaswamy Temple Road, a 9 m
 * tertiary road, and a stand on it was being refused as if it were a gap between buildings.
 */
function streetLaneClearance(x: number, z: number) {
  let best = Infinity
  for (const r of ROADS) {
    if (!STREET_KINDS.has(r.k)) continue
    const p = r.p
    for (let i = 1; i < p.length; i++) {
      const [x0, z0] = p[i - 1]
      const [x1, z1] = p[i]
      const dx = x1 - x0
      const dz = z1 - z0
      const L2 = dx * dx + dz * dz
      const t = L2 ? Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / L2)) : 0
      const d = Math.hypot(x0 + t * dx - x, z0 + t * dz - z) - r.w / 2
      if (d < best) best = d
    }
  }
  return best
}

/** Distance from a point to the nearest carriageway edge of any other mapped street. */
function laneClearance(x: number, z: number) {
  let best = Infinity
  for (const r of ROADS) {
    const p = r.p
    for (let i = 1; i < p.length; i++) {
      const [x0, z0] = p[i - 1]
      const [x1, z1] = p[i]
      const dx = x1 - x0
      const dz = z1 - z0
      const L2 = dx * dx + dz * dz
      const t = L2 ? Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / L2)) : 0
      const d = Math.hypot(x0 + t * dx - x, z0 + t * dz - z) - r.w / 2
      if (d < best) best = d
    }
  }
  return best
}

const cafes = POIS.filter((p) => p.k === 'cafe' || p.k === 'restaurant').slice(0, 3)

/**
 * Every board in the row with the point an arrival aims at: the board's centre on its plot's street
 * face, `d/2 + 0.04` out along the plot's road-facing normal. The plot transform is the one the mesh
 * uses; `__boardPos` reports where each board actually landed so the two can be compared rather than
 * trusted.
 */
const BOARD_ROWS = FRONTAGE.flatMap((p) => {
  const title = p.board?.title ?? p.shop?.sign?.title
  if (!title) return []
  const lz = p.d / 2 + 0.04
  const sn = Math.sin(p.rot)
  const cs = Math.cos(p.rot)
  return [{ label: title, x: p.x + lz * sn, z: p.z + lz * cs, nx: sn, nz: cs }]
})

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
  boards: BOARD_ROWS,
  ground: () => 0,
  blocked: (x, z) => z > coastZ(x) + 6,
  // The Bay of Bengal, by the measured waterline rather than the walk bound's slack: an arrival that
  // aims past this line is refused in words instead of being nudged back onto the sand.
  water: (x, z) => z > coastZ(x),
  // Beach Road is the only street this district has built. A stand point further than 26 m from its
  // line is on data, not on ground: the Novotel row put the visitor 266 m off the road, over the
  // ocean plane, with nothing in sight and nothing said.
  // The built street is Beach Road and the lanes that reach off it. A building 80 m inland is
  // reached by a real residential street or service lane in the OSM data, so its gate is a place a
  // person can stand - better than the footpath with the back of the row in the way.
  street: (x, z) => roadDistance(x, z) <= 26 || laneClearance(x, z) <= 6,
  roadDist: (x, z) => roadDistance(x, z),
  streetLane: (x, z) => streetLaneClearance(x, z) <= 6,
  // The modelled corridor: within 60 m of a mapped street. It used to measure only the frontage road
  // line, so everything east of the old extract's edge read as unbuilt even where the street and its
  // buildings were mapped. The fresh extract put 590 buildings and 347 ways there, and the corridor
  // follows the network rather than one line. Bounded to the stretch the district builds.
  built: (x, z) => laneClearance(x, z) <= 60 && x >= -622 && x <= 1294,
  // Direction of Beach Road at a point, so anything that needs to stand back along the street rather
  // than across it (the opening camera) can ask instead of guessing from two positions.
  tangent: (x, z) => {
    let best = Infinity
    let dir: [number, number] = [1, 0]
    for (let i = 1; i < ROAD_LINE.length; i++) {
      const [x0, z0] = ROAD_LINE[i - 1]
      const [x1, z1] = ROAD_LINE[i]
      const dx = x1 - x0
      const dz = z1 - z0
      const L2 = dx * dx + dz * dz
      const t = L2 ? Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / L2)) : 0
      const d = Math.hypot(x0 + t * dx - x, z0 + t * dz - z)
      if (d < best) {
        best = d
        const L = Math.sqrt(L2) || 1
        dir = [dx / L, dz / L]
      }
    }
    return dir
  },
  peopleOk: onPaving,
  peopleHome: pavingNear,
  surface: (x, z) => OSM_ZONE.surface(x, z),
  // The landmark tier. A person works out where they are from the famous things, so these are the
  // places that get a readable label at walking distance and that sort first in Places. The flag is
  // DATA on a place (landmark: true plus why), not a list in a component, so another city can carry
  // its own without a rewrite. `edge` records how far the geometry may go, taken from a dated frame;
  // where there is no frame the entry says so rather than leaving it looking like an oversight.
  landmarks: [
    { x: PORTAL.x, z: PORTAL.z, r: 8, label: 'PORTAL PLAZA' },
    {
      x: SUB.x, z: SUB.z, r: 18, label: 'INS KURSURA · SUBMARINE MUSEUM', landmark: true,
      why: 'the hull is the one object on this beach nobody has to be told about',
      edge: 'Beach Road side: glass balustrade on a paved forecourt edge with a separate low blue wall and a planted strip between, from a single 25 Jun 2017 frame (camera-placed, not corroborated). Nothing beyond them built.',
    },
    {
      x: -494, z: 122, r: 24, label: 'KALI TEMPLE', stand: { x: -494, z: 152 }, landmark: true,
      why: 'the arrival landmark of the district',
      edge: 'No dated arrival-side frame exists. Built from the reality records only: no inferred entrance, no inferred path, nothing invented about how it meets the street.',
    },
    {
      x: 677.3, z: -488.8, r: 22, label: 'TU-142 · AIRCRAFT MUSEUM', landmark: true,
      why: 'one of the three maritime museums that make this stretch legible',
      edge: 'Beach Road-facing edge: lawn meeting the promenade at a low green-and-white kerb with a marked cycle lane outside, no fence and no gate, from a single 27 Mar 2024 frame. Rest of the perimeter unknown and not built.',
    },
    {
      x: 509.9, z: -411.1, r: 20, label: 'SEA HARRIER MUSEUM', landmark: true,
      why: 'the third of the three museums, opened 2023',
      edge: 'Broad steps from the paved plaza to the entrance, no gate in that view, from a single 27 Mar 2024 frame; same photographer and outing as the TU-142 frame, so not independent. Beach Road out of frame.',
    },
    {
      x: -425.1, z: 76.7, r: 6, label: 'Cafe Coffee Day',
      why: 'Recorded from its signboard, not confirmed as a business.',
    },
    {
      x: -396.7, z: 63.7, r: 6, label: 'A N Beach Hospital - Multi Speciality Hospital',
      why: 'Recorded from its signboard, not confirmed as a business.',
    },
    {
      x: -378.6, z: 67.7, r: 6, label: 'PERCOLATOR Coffee House',
      why: 'Recorded from its signboard, not confirmed as a business.',
    },
    {
      x: -378.6, z: 67.7, r: 6, label: 'temptoys',
      why: 'Recorded from its signboard, not confirmed as a business.',
    },
    {
      x: -378.6, z: 67.7, r: 6, label: 'PUNJABI GRILL',
      why: 'Recorded from its signboard, not confirmed as a business.',
    },
    {
      x: -143.5, z: -85.8, r: 6, label: 'Baba Cha',
      why: 'Recorded from its signboard, not confirmed as a business.',
    },
    {
      x: -117.8, z: -99.2, r: 6, label: 'Shubham Cafe',
      why: 'Recorded from its signboard, not confirmed as a business.',
    },
    {
      x: -108.6, z: -94.2, r: 6, label: 'Stark Cafe',
      why: 'Recorded from its signboard, not confirmed as a business.',
    },
    {
      x: -27.9, z: -137.4, r: 6, label: 'Beach View Holiday Home',
      why: 'Recorded from its signboard, not confirmed as a business.',
    },
    {
      x: 419.5, z: -347.8, r: 6, label: 'Kandhari',
      why: 'Recorded from its signboard, not confirmed as a business.',
    },
    {
      x: 427.2, z: -351.3, r: 6, label: 'Ramyun',
      why: 'Recorded from its signboard, not confirmed as a business.',
    },
    {
      x: 441.1, z: -362.9, r: 6, label: 'Madras Filter Coffee',
      why: 'Recorded from its signboard, not confirmed as a business.',
    },
    {
      x: -289.0, z: -40.8, r: 6, label: "Vishwapriya Function Hall",
      why: 'Placed on the street-facing edge of its mapped building, not recorded at a door.',
    },
    {
      x: -442.9, z: 27.4, r: 6, label: "Sagar Vihar",
      why: 'Placed on the street-facing edge of its mapped building, not recorded at a door.',
    },
    {
      x: -231.1, z: -58.4, r: 6, label: "Swagruha Coral",
      why: 'Placed on the street-facing edge of its mapped building, not recorded at a door.',
    },
    {
      x: -191.5, z: -188.3, r: 6, label: "Rukmini Sameta Pushparanga Kalyana Mandapam",
      why: 'Placed on the street-facing edge of its mapped building, not recorded at a door.',
    },
    {
      x: 64.0, z: -249.9, r: 6, label: "Payila Classic Avenue",
      why: 'Placed on the street-facing edge of its mapped building, not recorded at a door.',
    },
    {
      x: 82.4, z: -260.1, r: 6, label: "Siri Vinayagar",
      why: 'Placed on the street-facing edge of its mapped building, not recorded at a door.',
    },
    {
      x: 189.2, z: -324.3, r: 6, label: 'Aqua Sports Complex',
      why: 'Position recorded for its OpenStreetMap way, not a door survey.',
    },
    {
      x: -854.8, z: 178.1, r: 6, label: "WelcomCafe Oceanic, Welcomhotel",
      why: "Position from OpenStreetMap way 874659917 for the hotel, not a door survey.",
    },
    {
      x: 1055.4, z: -698.9, r: 6, label: "Paradise",
      why: 'Placed on the street-facing edge of the building its address names, Sanpra Bay View Hotel, not recorded at a door.',
    },
    {
      x: 1366.3, z: -876.1, r: 6, label: "Aura Spa, THE Park",
      why: 'Placed on the street-facing edge of the hotel building that lists it, not recorded at a door.',
    },
    {
      x: 1366.3, z: -876.1, r: 6, label: "Bamboo Bay, The Park",
      why: 'Placed on the street-facing edge of the hotel building that lists it, not recorded at a door.',
    },
    { x: 545, z: -476, r: 90, label: 'AU CONVENTION CENTRE' },
    { x: -150, z: 50, r: 120, label: 'RK BEACH' },
    { x: 0, z: 0, r: 460, label: 'BEACH ROAD' },
  ],
  // Stop one is a short errand to a named resident a few metres away, because the first thing a
  // visitor does should teach the walk control while they are still interested. The submarine is a
  // landmark moored on this beach, so it is stop two and the card says so. The 1,278.6 m between the
  // temple and the submarine is a straight-line distance and nothing more: no walking route or
  // walking distance between them is published, so no caption may call it one.
  guide: [
    { x: SPAWN.x + 6, z: SPAWN.z + 12.5, r: 7, title: 'Say hello on the promenade', hint: 'A resident is waiting' },
    { x: SUB.x, z: SUB.z - 12, r: 22, title: 'Walk along to the submarine', hint: 'INS Kursura, on the beach' },
  ],
  area: 'BEACH ROAD',
  spawn: SPAWN,
  portal: PORTAL,
  arrival: ARRIVAL,
  spots: {
    'rk-submarine': { label: 'SUBMARINE MUSEUM', blurb: 'By the INS Kursura', slots: [[SUB.x + 10, SUB.z - 8, 0], [SUB.x - 4, SUB.z - 8, 0.4], [SUB.x + 2, SUB.z + 8, 3]] },
    // On the SEA-side footpath, not on the carriageway: these slots used to sit at SPAWN.z + 2..10,
    // which is the road centreline and the inland lane, so the promenade residents were standing in
    // traffic. The sea-side footpath is about 12 m off the centreline here.
    'rk-promenade': { label: 'BEACH ROAD', blurb: 'Facing the Bay of Bengal', slots: [[SPAWN.x + 6, SPAWN.z + 12.5, 0], [SPAWN.x + 12, SPAWN.z + 11, 0], [SPAWN.x - 6, SPAWN.z + 13.5, 0]] },
    'rk-portal': { label: 'PORTAL PLAZA', blurb: 'Where travellers arrive', slots: [[PORTAL.x - 4, PORTAL.z + 3, Math.PI], [PORTAL.x + 4, PORTAL.z + 3, Math.PI], [PORTAL.x, PORTAL.z + 6, Math.PI]] },
    'rk-sand': { label: 'ON THE SAND', blurb: 'Barefoot by the water', slots: [[SPAWN.x - 20, SPAWN.z + 50, 0.4], [SPAWN.x + 20, SPAWN.z + 40, -0.4], [SPAWN.x, SPAWN.z + 60, 0]] },
  },
  breaks: cafes.map((c) => ({ x: c.x, z: c.z + 2.5, face: 0 })),
  trees: PALMS.map((t) => ({ x: t.x, z: t.z })),
  radio: [SPAWN.x + 4, 2.4, SPAWN.z + 3],
  orbit: [SUB.x + 10, 8, SUB.z - 20],
})
void near
