import type * as THREE from 'three'

// Live positions of people in the district — used for player collision now,
// proximity + interaction in Phase 4.

export const bodies = new Map<string, THREE.Vector3>()

/** The player's live position (so people can turn to face you) and pose (sent to the live city). */
export const player = { pos: null as THREE.Vector3 | null, facing: 0, anim: 'idle' as 'idle' | 'walk' | 'run' }

const BODY_R = 0.35
// How much of the overlap is turned into sideways drift. A pure radial push-out cancels a head-on
// step exactly, so a standing person could pin the player until he strafed; a tangent lets him
// slide round instead. 0 stops dead, 1 is all slide.
const SLIDE = 0.7

export function resolveBodies(pos: THREE.Vector3, r: number, wishX = 0, wishZ = 0) {
  for (const [id, b] of bodies) {
    if (id === 'portal') continue // a travel target, not a person
    const dx = pos.x - b.x
    const dz = pos.z - b.z
    const min = r + BODY_R
    const d2 = dx * dx + dz * dz
    if (d2 >= min * min || d2 < 1e-8) continue
    const d = Math.sqrt(d2)
    const overlap = min - d
    const nx = dx / d
    const nz = dz / d
    // perpendicular to the push-out, on the side the player is already drifting toward
    const side = wishX * -nz + wishZ * nx >= 0 ? 1 : -1
    pos.x += nx * overlap + -nz * side * overlap * SLIDE
    pos.z += nz * overlap + nx * side * overlap * SLIDE
  }
}

if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') {
  ;(window as unknown as { __bodies?: typeof bodies }).__bodies = bodies
}
