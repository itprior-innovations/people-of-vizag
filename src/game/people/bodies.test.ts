import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { bodies, resolveBodies } from './bodies'

/** A player walking straight at a standing person must get past, not stall. */
function walk(wish: THREE.Vector3, start: THREE.Vector3, steps = 300) {
  const pos = start.clone()
  const dt = 1 / 60
  const speed = 3.2
  for (let i = 0; i < steps; i++) {
    pos.x += wish.x * speed * dt
    pos.z += wish.z * speed * dt
    resolveBodies(pos, 0.35, wish.x, wish.z)
  }
  return pos
}

describe('a person in the path', () => {
  it('does not stop the player dead when he walks straight at them', () => {
    bodies.clear()
    bodies.set('kiran', new THREE.Vector3(0, 0, 0))
    // 4 m away, walking due −Z at the body for 5 seconds
    const end = walk(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 0, 4))
    expect(end.z).toBeLessThan(-1)
    bodies.clear()
  })

  it('never leaves the player standing inside them', () => {
    bodies.clear()
    bodies.set('kiran', new THREE.Vector3(0, 0, 0))
    const pos = new THREE.Vector3(0, 0, 0.1)
    resolveBodies(pos, 0.35, 0, 0)
    expect(Math.hypot(pos.x, pos.z)).toBeGreaterThan(0.35 + 0.35 - 0.01)
    bodies.clear()
  })

  it('walks past on either side of the tangent, whichever way he drifts', () => {
    bodies.clear()
    bodies.set('kiran', new THREE.Vector3(0, 0, 0))
    const right = walk(new THREE.Vector3(0.08, 0, -1).normalize(), new THREE.Vector3(0.3, 0, 4))
    const left = walk(new THREE.Vector3(-0.08, 0, -1).normalize(), new THREE.Vector3(-0.3, 0, 4))
    expect(right.z).toBeLessThan(-1)
    expect(left.z).toBeLessThan(-1)
    bodies.clear()
  })
})
