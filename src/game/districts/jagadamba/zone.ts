import type { Zone, ZoneBoard, ZoneShelter, ZoneFiller } from '../dwarakanagar/zone'
import fillerRaw from './filler.json'

// The Jagadamba Junction zone: the cinema's own fascia and the bus bay in front of it.
//
// Reference: a photograph dated 28 January 2024, taken from Chitralaya Road facing the
// theatre. Jagadamba Junction Bus Stop, Vizag, Wikimedia Commons, CC BY 4.0, photographer
// credited as named on the file page. The lettering below is drawn as text on our own
// geometry; nothing is baked from the photograph.
//
// Placement is derived from the building footprint in ./osm.json, the named polygon
// "Jagadamba - Ramadevi - Sharada Multiplex":
//   frontage edge  (100.6, -121.7) -> (124.7, -112.0), 26.0 m, 7.7 m from Chitralaya Road
//   outward normal (-0.37, 0.93), taken away from the footprint centroid
//   a viewer on the road stands at (109.8, -109.7) looking along (0.37, -0.93)
//   that viewer's left is (-0.93, -0.37), which is the A end, so the shelter is at (100.6, -121.7)
//
// K TOWER and a physical VISAKHAPATNAM board are deliberately absent: the check could not
// place either in any dated view, so they are unknown rather than known-absent.

const MID = { x: 112.7, z: -116.8 }
const NORMAL = { x: -0.37, z: 0.93 }
const FACE_ROT = Math.atan2(NORMAL.x, NORMAL.z) // 0 faces +z; this turns the board to the road
const PROUD = 0.22 // stand the fascia off the wall so it reads as a board, not paint

const FASCIA: ZoneBoard = {
  x: MID.x + NORMAL.x * PROUD,
  y: 6.2,
  z: MID.z + NORMAL.z * PROUD,
  rot: FACE_ROT,
  w: 15.5,
  h: 2.9,
  spec: {
    // The cinema's own lettering: the house name across the fascia, the two screens beneath it.
    title: 'JAGADAMBA CINEMAS',
    sub: 'SHARADA · RAMADEVI',
    kn: 'జగదాంబ',
    bg: '#14324F',
    fg: '#F6E9C8',
  },
  frame: '#0B1B2B',
}

const SHELTER: ZoneShelter = { x: 100.6, z: -121.7, rot: FACE_ROT, w: 4.6, d: 1.6, h: 2.6 }

const BAY_PANEL: ZoneBoard = {
  x: SHELTER.x + NORMAL.x * 0.1,
  y: 2.15,
  z: SHELTER.z + NORMAL.z * 0.1,
  rot: FACE_ROT,
  w: 3.0,
  h: 0.62,
  spec: { title: 'BUS BAY', sub: 'JAGADAMBA Jn.', bg: '#14181C', fg: '#FFFFFF' },
  frame: '#2A2F35',
}

// Filler massing on the open land between the mapped blocks. OSM has 61 building ways in a
// 318 x 334 m box here, so the junction is genuinely open in the data; it reads as a crossroads in a
// field rather than the centre of a city. Every patch is listed in ./filler.json with its reason and
// the method that produced it, so the set can be reviewed or removed in one pass.
const FILLER = fillerRaw as unknown as { patches: ZoneFiller[] }

export const JAGADAMBA_ZONE: Zone = {
  name: 'JAGADAMBA JUNCTION',
  bounds: [60, 160, -190, -100],
  pois: [],
  heights: [],
  park: null,
  spawn: { x: -213, z: 0, face: 0.785 },
  gate: { x: -213, z: 0, face: 0.785 },
  terminal: [0, 0, 0, 0],
  boards: [FASCIA, BAY_PANEL],
  shelter: SHELTER,
  // The clock tower. OSM has it as a node (tourism=artwork, 17.71241/83.30301) and the pipeline only
  // builds footprints, so it was dropped; the record gives its form. Position from the node, form
  // from street_reality_record jagadamba-01 landmarks[0].
  monuments: [{ kind: 'clocktower', x: 213.3, z: -157.0, rot: 0, half: 3.6 }],
  filler: FILLER.patches,
  extraLandmarks: [
    { x: 213.3, z: -157.0, r: 15, label: 'JAGADAMBA CLOCK TOWER' },
    { x: SHELTER.x, z: SHELTER.z, r: 9, label: 'JAGADAMBA BUS BAY' },
    { x: MID.x, z: MID.z, r: 26, label: 'JAGADAMBA CINEMAS' },
  ],
}
