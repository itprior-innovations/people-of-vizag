import raw from './zone.json'
import type { V2 } from '../rkbeach/osm'
import type { SignSpec } from '../../textures'

// The Dwaraka Nagar / Diamond Park / RTC Complex zone, block by block.
//
// Reference for every street and block:
//  - OpenStreetMap extract of the zone, pulled straight from the OSM API
//    (https://api.openstreetmap.org/api/0.6/map?bbox=83.2985,17.7235,83.3095,17.7325, fetched 2026-12-11):
//    footprints, lane names, real shop/amenity names, building:levels where mapped.
//    Data (c) OpenStreetMap contributors, ODbL.
//  - Google Maps / Apple Maps place lookups for the named landmarks (Diamond Park,
//    the APSRTC terminals, the lanes) used to confirm what each block is.
//  - Street-level look for the blocks follows the same rule as the rest of the city:
//    build our own blocks from what the street shows, never copy the imagery.
//
// Sign text is the OSM name tag, unverified beyond that mapping.

export type ZonePoi = { n: string; k: string; x: number; z: number; te?: string }
export type ZoneLevels = { x: number; z: number; l: number | null; h: number | null }

/** An authored sign face: a real board on a real building, text drawn as text, never a photograph. */
export type ZoneBoard = {
  x: number
  y: number
  z: number
  rot: number
  w: number
  h: number
  spec: SignSpec
  frame?: string
}

/** A bus shelter: posts, a roof slab and the slat panel that carries the bay's name. */
export type ZoneShelter = { x: number; z: number; rot: number; w: number; d: number; h: number }

export type Zone = {
  name: string
  /** [minX, maxX, minZ, maxZ] in district metres. */
  bounds: [number, number, number, number]
  pois: ZonePoi[]
  /** Real OSM building:levels for zone buildings, keyed by footprint centre. */
  heights: ZoneLevels[]
  park: V2[] | null
  /** Where you arrive in the district: Diamond Park Road, beside the park. */
  spawn: { x: number; z: number; face: number }
  /** The park gate, on its road side. */
  gate: { x: number; z: number; face: number }
  /** APSRTC Dwaraka Bus Station / RTC Complex apron [minX, maxX, minZ, maxZ]. */
  terminal: [number, number, number, number]
  /** Which district-specific detail pass builds this zone's blocks. Absent: the generic world only. */
  detail?: 'dwaraka'
  /** Authored boards: the lettering a place is actually known by, drawn as text on real geometry. */
  boards?: ZoneBoard[]
  /** A bus shelter with its slat panel, when the zone has one. */
  shelter?: ZoneShelter | null
  /** Extra landmarks the prompt can name, beyond the ones the generic world infers. */
  extraLandmarks?: { x: number; z: number; r: number; label: string }[]
  /**
   * Authored structures the OSM extract cannot carry, because OSM maps them as a node rather than a
   * footprint and the pipeline only builds footprints. Each one is built from a record, never from
   * the node alone: the node gives the position, the record gives the form.
   */
  monuments?: ZoneMonument[]
  /**
   * Authored filler massing where OSM has no footprint at all, so the ground reads as a city block
   * rather than open land. Every patch carries its reason and is listed in one file, so the whole
   * set can be reviewed or removed in one pass.
   */
  filler?: ZoneFiller[]
}

/** A filler block: a footprint, a height and the reason it exists. */
export type ZoneFiller = { x: number; z: number; w: number; d: number; h: number; reason: string; storeys?: number }

/** A structure with a position from OSM and a form from a named record. */
export type ZoneMonument = {
  kind: 'clocktower'
  x: number
  z: number
  rot?: number
  /** Half-width of the solid, for the collider that stops a player walking through it. */
  half?: number
}

const base = raw as unknown as Omit<Zone, 'spawn' | 'gate' | 'terminal'>

export const DWARAKA_ZONE: Zone = {
  ...base,
  detail: 'dwaraka',
  spawn: { x: -117.2, z: 303.6, face: -0.068 },
  gate: { x: -122.6, z: 300.5, face: Math.PI / 2 },
  terminal: [168, 352, 588, 664],
}

/** Telugu for the fixed boards. Lane numbers are built at runtime. */
export const ZONE_TE = {
  dwaraka: 'ద్వారకా నగర్',
  diamondPark: 'డైమండ్ పార్క్',
  rtc: 'ఆర్టీసీ కాంప్లెక్స్',
  busStation: 'బస్ స్టేషన్',
} as const
