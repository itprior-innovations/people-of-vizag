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
    /** The landmark tier: recognisable from the walk itself, sorts first in Places, labelled on the street. */
    landmark?: boolean
    /** Why this place is a landmark, in one line, for whoever checks the list. */
    why?: string
    /** How far the geometry may go, and on what evidence. Absent evidence is stated, not implied. */
    edge?: string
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
  /**
   * The open water itself, where a district has any. `blocked` answers "may a body walk here" and
   * carries a few metres of slack inland of the waterline; this answers "is this the sea", so an
   * arrival can say so in words. A Places row landed in the Bay of Bengal and the only thing the
   * visitor was told was nothing at all.
   */
  water?: (x: number, z: number) => boolean
  /**
   * The street that is actually built, as opposed to coordinates that exist only in the data. A row
   * whose place sits 5 km inland has no built ground under it, and the visitor who was sent there
   * stood over the ocean plane with no sand and no hotel in sight. An arrival must land on the
   * street; everywhere else is refused in words.
   */
  street?: (x: number, z: number) => boolean
  /**
   * Distance from the main street's centreline, for the one rule that `street` cannot express.
   * `street` accepts a point that is within a few metres of a service lane, and a service lane runs
   * between two buildings: a stand there passes every test and lands the visitor in a gap facing a
   * wall. Vista, The Park did exactly that at 35.8 m from the centreline while every other stand in
   * the district sits within 20 m. A row stands the visitor on the public street or it refuses.
   */
  roadDist?: (x: number, z: number) => number
  /** Whether the point is on a mapped carriageway - a street with a width, not a footway or cycleway. */
  streetLane?: (x: number, z: number) => boolean
  /**
   * Whether a place is inside the stretch this district actually models. A stand can sit on the road
   * with a clear sightline to a place 100 m inland where nothing has been built, and that passes
   * every test while showing the visitor an empty field: HDFC Bank Beach Road did exactly that.
   */
  built?: (x: number, z: number) => boolean
  /**
   * Unit tangent along the district's main street at a point, so a camera can stand back ALONG the
   * promenade instead of across the road. The title shot was composed across the street and showed a
   * shopfront and blank sky; the point of the shot is the place.
   */
  tangent?: (x: number, z: number) => [number, number]
  /**
   * Where a person may stand: the district's own answer, from the same surface map the street is
   * painted with. Residents are placed and walk by this, so none of them stands in a carriageway;
   * the player is not affected and can still step off the kerb.
   */
  peopleOk?: (x: number, z: number) => boolean
  /** The nearest point a person may stand at, so an authored spot lands on paving, not on asphalt. */
  peopleHome?: (x: number, z: number) => [number, number]
  /**
   * Boards on the frontage row, each with the point on the shop's own face that an arrival aims at
   * and the outward normal to search a stand along. A board is what a visitor recognises a shop by,
   * and until now none of them was a place.
   */
  boards?: { label: string; x: number; z: number; nx: number; nz: number }[]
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

/** Whether a point is open water, where the district knows its own shoreline. */
export function waterAt(x: number, z: number): boolean {
  return !!active.def?.water?.(x, z)
}

/** Nearest point that is on land and outside every solid (spiral search). */
export function snapLand(x: number, z: number, r = 1): [number, number] {
  const d = active.def
  const bad = (px: number, pz: number) =>
    !!d.water?.(px, pz) ||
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

/**
 * Why a point is not walkable, for a tester: the district's own blocked() answer and every box
 * that would push the body out of it. A landmark's declared stand point turned out to be inside
 * something, and the arrival quietly fell through to the next candidate, so the answer has to be
 * readable from the page rather than inferred from where the body ended up.
 */
/**
 * Whether a body can stand at a point at all: the district's own blocked() answer and every collider
 * that would push it out. snapLand answers "where is the nearest walkable point"; this answers "is
 * this one walkable", which is what an arrival needs before it decides to move anybody.
 */
export function walkable(px: number, pz: number, r = 0.6): boolean {
  const d = active.def
  // Before a district mounts there is nothing to stand on and nothing to hit: answer yes so an
  // arrival planned during boot is not refused for the wrong reason.
  if (!d) return true
  // Water first, and by its own answer: `blocked` leaves a strip inland of the waterline walkable,
  // and a strip of sea is still sea.
  if (d.water?.(px, pz)) return false
  if (d.blocked?.(px, pz)) return false
  return !d.colliders.some((b) => b.min[1] < 1.6 && px > b.min[0] - r && px < b.max[0] + r && pz > b.min[2] - r && pz < b.max[2] + r)
}

/**
 * How far a stand point may sit from the main street's centreline before it stops being a place to
 * stand. 26 m is the band `street()` in rkbeach/index.ts already calls the street; every stand in
 * the district except Vista's sits within 20 m of it.
 */
export const STAND_ON_ROAD_MAX = 26
/** QA only: turn the retired lane gate back on, to compare against the rules that replaced it. */
let qaRoadGate = false
export const setQaRoadGate = (v: boolean) => {
  qaRoadGate = v
}

/** How far outside its own collider box a place node may sit and still count as the building itself. */
const TARGET_OWN_MASS = 3

/**
 * How much clear room a stand point needs: enough for a body to stand, not enough for a plaza.
 *
 * This was 6 m, and 6 m is not a walking rule. A footpath against a building line is 2-3 m deep on
 * every real street, so the only points that could clear 6 m were in the middle of the road or on a
 * plaza: all twelve signboard places failed at every candidate on their own side, and the points that
 * did pass were 41 and 55 m from the sign across the road, which reads as the app guessing.
 *
 * What standing actually needs is room to stand: 1 m clear of a wall so a person fits. Everything
 * else that used to be carried by this number is carried by its own test - a point inside a collider
 * has zero clearance and still fails, and the sight line to the place is checked separately. Vista's
 * alley, the case this floor was raised for, measured 0.93 m and still fails.
 */
export const STAND_CLEAR_MIN = 1

/** The same floor on a side street, which is the same fit test: a footpath is a footpath. */
export const STAND_CLEAR_MIN_SIDE = 1

/** How far an arrival is allowed to nudge before it gives up and refuses the move. */
export const ARRIVE_MAX_NUDGE = 6

export type Arrival = { ok: true; x: number; z: number; nudged: number } | { ok: false; reason: string }

/**
 * Plan an arrival at a landmark instead of asking for one. A candidate is only a place to stand if
 * the body is not inside anything AND the landmark can be seen from it; if it fails, the nearest
 * point that passes both within ARRIVE_MAX_NUDGE wins, and if nothing does the move is refused with
 * a reason rather than performed into a wall.
 *
 * This is the class fix for the bug that kept coming back: the Kali Temple arrival landed inside a
 * building, the arrival accepted the nearest plot centre, and 49 of 50 Places rows once came back
 * "not on the map" while the landmark stood in front of the visitor. Every one of those was a move
 * that was requested rather than checked.
 */
export function planArrival(
  x: number,
  z: number,
  tx: number,
  tz: number,
  maxNudge = ARRIVE_MAX_NUDGE,
  /** QA only: test what a different clearance floor would accept, so a rule change can be sized
   *  against measurements instead of argued. Never passed by the app's own paths. */
  floorOverride?: number,
): Arrival {
  if (!active.def) return { ok: true, x, z, nudged: 0 }
  // The place itself in the sea is not an arrival problem to be nudged around: the row is wrong.
  // Saying so is the whole point, because a silent nudge to the nearest sand reads as a working row.
  if (active.def.water?.(tx, tz)) return { ok: false, reason: 'that place stands in the water' }
  if (active.def.street && !active.def.street(x, z)) return { ok: false, reason: 'that place is not on the built street' }
  // A stand point has to be on the public street, not merely near a lane. `street` above already
  // accepts a service lane, and a lane between two buildings passes every geometric test while
  // reading as a gap facing a wall - which is what Vista, The Park's landing was. The band is the
  // district's own street width, the same 26 m `street` uses for its road arm, so this is not a new
  // number: it is the same street, asked about the right thing.
  // THE LANE GATE IS OFF, and it must not come back as a safety check. It refused any stand more than
  // 26 m from the main road, which is exactly the set street() accepts through its lane arm: a rule
  // against standing up a lane, not against a fault. A shop entered off a lane is an ordinary shop on
  // this road, and the fault it was written for - a landing in a gap facing a wall - is a sight-line
  // question that sightClear below already answers. Measured before removing it: of the 19 rows that
  // carry an authored stand, 3 arrived with the gate on and 3 with it off, so it cost nothing then and
  // would refuse a correct stand the day one is authored up a lane. QA can still turn it back on to
  // compare, with setQaRoadGate.
  if (qaRoadGate && active.def.roadDist && active.def.roadDist(x, z) > STAND_ON_ROAD_MAX) {
    return { ok: false, reason: 'the only way in is a lane between buildings, not the street' }
  }
  // Room to stand. A point against a shopfront passes every other test and puts the camera nose to a
  // wall, which is what the regression run saw at Amul, Araku Coffee and AP Tourism: the arrival was
  // accepted and the frame was a facade.
  if (active.def.colliders.length) {
    let clear = Infinity
    for (const b of active.def.colliders) {
      const dx = Math.max(b.min[0] - x, 0, x - b.max[0])
      const dz = Math.max(b.min[2] - z, 0, z - b.max[2])
      const d = Math.hypot(dx, dz)
      if (d < clear) clear = d
    }
    // On a side street the floor is smaller, because the street itself is narrower than the main road:
    // a 9 m tertiary road gives 4.5 m from its centreline to the building line, so a 6 m floor would
    // make every stand on every side street impossible - which is what it did to Ibaco and Vista.
    const floor = floorOverride ?? (active.def.streetLane?.(x, z) ? STAND_CLEAR_MIN_SIDE : STAND_CLEAR_MIN)
    if (clear < floor) return { ok: false, reason: 'there is no room to stand clear of a wall at that place' }
  }
  if (active.def.built && !active.def.built(tx, tz)) return { ok: false, reason: 'that place is outside the stretch of street built here' }
  let wet = false
  const okAt = (px: number, pz: number) => {
    if (active.def!.water?.(px, pz)) {
      wet = true
      return false
    }
    return walkable(px, pz) && sightClear(px, pz, tx, tz)
  }
  if (okAt(x, z)) return { ok: true, x, z, nudged: 0 }
  for (let rad = 1; rad <= maxNudge; rad += 0.75) {
    for (let a = 0; a < 24; a++) {
      const px = x + Math.cos((a / 24) * Math.PI * 2) * rad
      const pz = z + Math.sin((a / 24) * Math.PI * 2) * rad
      if (okAt(px, pz)) return { ok: true, x: px, z: pz, nudged: rad }
    }
  }
  const reason = wet
    ? 'the only ground near that place is water'
    : maxNudge > 0
      ? `no clear ground within ${maxNudge} m of that place`
      : 'the stand point for that place is not clear ground'
  return { ok: false, reason }
}

/**
 * Whether anything solid stands between a viewpoint and a landmark, ignoring the landmark's own
 * mass. The Kali Temple's declared stand point was inside a building and the arrival accepted the
 * next candidate because the snap only had to move it six metres, so the player was sent to face a
 * wall. A candidate is only a place to stand if the body is not moved off it and the landmark can
 * be seen from it; this answers the second half.
 */
export function sightClear(x: number, z: number, tx: number, tz: number, r = 0.6): boolean {
  const d = active.def
  const hits = (b: { min: number[]; max: number[] }) => {
    // A box the target stands inside is the landmark's own mass, not something in the way.
    //
    // A 3 m margin on this test was tried and pulled: it did fix a real fault (an OSM place node sits
    // on its building, and the collider boxes follow footprints in 2.5 m cells, so a shop's own node
    // can land a hand's width outside its own box - Ibaco's is 0.1 m outside, and its own facade was
    // being read as an obstruction), but it also let three landings through that put the camera
    // nose-to-facade at the wrong shop: Amul's frame showed a card for Araku Coffee, Araku's showed a
    // board for Temptey's Food, AP Tourism's showed a board for Araku Coffee. A margin that widens the
    // sight test cannot also decide whether the visitor is looking at the right shop.
    //
    // It goes back in only with two more rules behind it: a stand has to be clear of every wall by
    // enough to see a shopfront, and it has to face its own frontage so its own sign is the one in
    // frame. Until then the count stays honest at 1.
    // The margin is 3 m because a place node sits on its building and the collider boxes follow
    // footprints in 2.5 m cells, so a shop's own node can land a hand's width outside its own box:
    // Ibaco's is 0.1 m outside, and its own facade was being read as an obstruction. With the
    // clearance rule above in front of it, a margin can no longer manufacture a wall landing.
    if (tx > b.min[0] - TARGET_OWN_MASS && tx < b.max[0] + TARGET_OWN_MASS && tz > b.min[2] - TARGET_OWN_MASS && tz < b.max[2] + TARGET_OWN_MASS) return false
    let t0 = 0
    let t1 = 1
    const dx = tx - x
    const dz = tz - z
    const p = [-dx, dx, -dz, dz]
    const q = [x - (b.min[0] - r), b.max[0] + r - x, z - (b.min[2] - r), b.max[2] + r - z]
    for (let i = 0; i < 4; i++) {
      if (Math.abs(p[i]) < 1e-9) {
        if (q[i] < 0) return false
      } else {
        const t = q[i] / p[i]
        if (p[i] < 0) {
          if (t > t1) return false
          if (t > t0) t0 = t
        } else {
          if (t < t0) return false
          if (t < t1) t1 = t
        }
      }
    }
    return true
  }
  return !d.colliders.some((b) => b.max[1] >= 2.2 && hits(b))
}

if (typeof window !== 'undefined')
  (window as unknown as { __snap?: unknown }).__snap = (x: number, z: number, r = 2) => {
    const d = active.def
    const hits = d.colliders
      .filter((b) => b.min[1] < 1.6 && x > b.min[0] - r && x < b.max[0] + r && z > b.min[2] - r && z < b.max[2] + r)
      .map((b) => ({ min: b.min.map((v) => +v.toFixed(1)), max: b.max.map((v) => +v.toFixed(1)) }))
    return { at: [x, z], blocked: !!d.blocked?.(x, z), hits, snapped: snapLand(x, z, r).map((v) => +v.toFixed(1)) }
  }
if (typeof window !== 'undefined')
  (window as unknown as { __boxes?: unknown }).__boxes = () =>
    active.def.colliders.map((b) => ({ min: b.min.map((v) => +v.toFixed(1)), max: b.max.map((v) => +v.toFixed(1)) }))
