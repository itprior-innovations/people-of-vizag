import { BOUNDS, type AABB } from '../layout'
import type { DistrictId } from './registry'

// The currently loaded district. Collision, routing, footsteps, landmarks and
// people all read from here, so only one district exists at a time.

export type Surface = 'asphalt' | 'pavers' | 'grass' | 'kota'
export type Pose = { x: number; z: number; face: number }
export type Spot = { label: string; blurb: string; slots: [number, number, number][] }

export type DistrictDef = {
  id: DistrictId
  colliders: AABB[]
  ground: (x: number, z: number) => number
  surface: (x: number, z: number) => Surface
  landmarks: {
    x: number
    z: number
    r: number
    label: string
    /**
     * Where the places list puts you when you pick this landmark. A landmark that owns its ground
     * declares its own frontage; without it the arrival is computed from the shopfront facing it,
     * which is right for a shop and wrong for a temple set back behind one.
     */
    stand?: { x: number; z: number }
  }[]
  /**
   * Places the zone authored itself, which the landmark panel may open even though no write-up
   * exists for them: a bus bay, a shelter. `landmarks` names everything you can be near (that is
   * what the HUD tag reads); this is the smaller list of things that can carry a card. Without it
   * the area tag could say JAGADAMBA BUS BAY while nothing offered to read it, and widening
   * `landmarks` instead would put an ABOUT prompt on every named OSM building and take the E key
   * away from the shops in front of them.
   */
  places?: { x: number; z: number; r: number; label: string }[]
  /** Fallback HUD sub-label when you're not near a landmark. */
  area: string
  /** Where you appear when you enter the game in this district. */
  spawn: Pose
  /** World-bounds clamp override [minX, maxX, minZ, maxZ] for large districts; default is +/-BOUNDS. */
  bbox?: [number, number, number, number]
  /** The portal ring (centre, facing) and where travellers step out of it. */
  portal: Pose
  arrival: Pose
  /** Spots people choose to hang out at (onboarding) — keyed by id. */
  spots: Record<string, Spot>
  /** Café-break spots for wandering residents. */
  breaks: Pose[]
  /** Positions birds sing from. */
  trees: { x: number; z: number }[]
  /** The radio the music leaks from while exploring (or none). */
  radio: [number, number, number] | null
  /** Guided first walk: stops in order, each cleared when you are within r metres. */
  guide?: { x: number; z: number; r: number; title: string; hint: string }[]
  /** Cells nobody can walk (open water…) for routing and wandering. */
  blocked?: (x: number, z: number) => boolean
  /** Camera orbit centre for the intro screen. */
  orbit: [number, number, number]
}

const registry = new Map<DistrictId, DistrictDef>()
export const registerDistrict = (d: DistrictDef) => registry.set(d.id, d)
export const getDistrict = (id: DistrictId) => registry.get(id) ?? registry.get('rkbeach')!

export const active = { def: null as unknown as DistrictDef }

const listeners = new Set<(d: DistrictDef) => void>()
export const onDistrictChange = (fn: (d: DistrictDef) => void) => (listeners.add(fn), () => listeners.delete(fn))

export function activateDistrict(id: DistrictId) {
  const d = registry.get(id)
  if (!d) return false
  if (active.def === d) return true
  /**
   * The walkable box comes from the district's own geometry, not from a constant.
   *
   * The player was clamped to +/-BOUNDS (440 m) unless a district overrode it, and RK Beach does not:
   * its frontage runs to x -530 and the Kali Temple stands at x -494, so the western end of the
   * district, temple included, was outside the clamp. Nothing could walk there, and a places row that
   * asked the body to go there was clamped back to -440 in the following frame, which is why a
   * landmark row appeared to do nothing and the card named something 54 m behind the camera.
   */
  // Only ever widen: a district whose geometry runs past the constant keeps its own extent, and
  // nothing that is inside the old box can be pushed out by this. Colliders are not used because
  // OSM districts add theirs per tile, after activation, so a box built from them would be too small
  // and would clamp the player into the first tile.
  if (!d.bbox) {
    let x0 = -BOUNDS, x1 = BOUNDS, z0 = -BOUNDS, z1 = BOUNDS
    for (const l of d.landmarks) {
      if (!Number.isFinite(l.x) || !Number.isFinite(l.z)) continue
      if (l.x - 80 < x0) x0 = l.x - 80
      if (l.x + 80 > x1) x1 = l.x + 80
      if (l.z - 80 < z0) z0 = l.z - 80
      if (l.z + 80 > z1) z1 = l.z + 80
    }
    d.bbox = [x0, x1, z0, z1]
  }
  active.def = d
  listeners.forEach((fn) => fn(d))
  return true
}

/** Nearest point that is on land and outside every solid (spiral search). */
export function snapLand(x: number, z: number, r = 1): [number, number] {
  const d = active.def
  const bad = (px: number, pz: number) =>
    !!d.blocked?.(px, pz) || d.colliders.some((b) => b.min[1] < 1.6 && px > b.min[0] - r && px < b.max[0] + r && pz > b.min[2] - r && pz < b.max[2] + r)
  if (!bad(x, z)) return [x, z]
  for (let rad = 1.5; rad < 80; rad += 1.5)
    for (let a = 0; a < 16; a++) {
      const px = x + Math.cos((a / 16) * Math.PI * 2) * rad
      const pz = z + Math.sin((a / 16) * Math.PI * 2) * rad
      if (!bad(px, pz)) return [px, pz]
    }
  return [x, z]
}
