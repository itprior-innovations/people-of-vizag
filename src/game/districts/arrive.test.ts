import { describe, expect, it } from 'vitest'
import { active, planArrival } from './active'

/**
 * The arrival check. The bug this exists for is not theoretical: the Kali Temple arrival landed
 * inside a building, and the arrival accepted the nearest plot centre because the only test was
 * "is this the closest point", never "can a body stand here and see the thing".
 */
const box = (x0: number, z0: number, x1: number, z1: number, h = 8) => ({
  min: [x0, 0, z0] as [number, number, number],
  max: [x1, h, z1] as [number, number, number],
})

function withDistrict(colliders: ReturnType<typeof box>[], blocked?: (x: number, z: number) => boolean) {
  const prev = active.def
  active.def = { colliders, blocked, landmarks: [], bbox: [-1000, 1000, -1000, 1000] } as unknown as typeof active.def
  return () => {
    active.def = prev
  }
}

describe('planArrival', () => {
  it('leaves a clear point alone', () => {
    const done = withDistrict([])
    try {
      const a = planArrival(0, 0, 40, 0)
      expect(a.ok).toBe(true)
      if (a.ok) expect(a.nudged).toBe(0)
    } finally {
      done()
    }
  })

  it('refuses a point against a wall instead of nudging it, and says why', () => {
    // A 4 m building with clear ground either side; the aim point is inside it. The arrival used to
    // nudge to the nearest clear ground within six metres, which is how a bank landed on a plaza: any
    // pavement near the aim satisfied it. The rule now is the stand point is exact or the row refuses,
    // and this test pins the refusal and its words so the nudge cannot come back quietly.
    const done = withDistrict([box(-2, -2, 2, 2)])
    try {
      const a = planArrival(0, 0, 40, 0)
      expect(a.ok).toBe(false)
      if (!a.ok) expect(a.reason).toMatch(/stand clear of a wall/)
    } finally {
      done()
    }
  })

  it('refuses when there is no clear ground within reach', () => {
    const done = withDistrict([box(-20, -20, 20, 20)])
    try {
      const a = planArrival(0, 0, 40, 0)
      expect(a.ok).toBe(false)
      if (!a.ok) expect(a.reason).toMatch(/stand clear of a wall|clear ground/)
    } finally {
      done()
    }
  })

  it('refuses a point the landmark cannot be seen from', () => {
    // a wall between the stand point and the landmark
    const done = withDistrict([box(10, -30, 12, 30)])
    try {
      const a = planArrival(0, 0, 40, 0)
      expect(a.ok).toBe(false)
    } finally {
      done()
    }
  })

  it('refuses water and other blocked ground', () => {
    const done = withDistrict([], (x) => x > -50)
    try {
      const a = planArrival(0, 0, 40, 0)
      expect(a.ok).toBe(false)
    } finally {
      done()
    }
  })
})
