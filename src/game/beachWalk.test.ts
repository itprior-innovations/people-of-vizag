import { expect, it } from 'vitest'
import { advanceWalk } from './beachWalk'

const stop = { x: 20, z: 20, r: 10, title: 'Stop', hint: 'Walk' }
it('counts only a new arrival, then arms the next stop after walking outside it', () => {
  const fresh = { next: 0, needsExit: true }
  expect(advanceWalk(fresh, stop, 20, 20)).toBe(fresh)
  const armed = advanceWalk(fresh, stop, 30, 20)
  expect(armed).toEqual({ next: 0, needsExit: false })
  expect(advanceWalk(armed, stop, 29, 20)).toEqual({ next: 1, needsExit: true })
  expect(advanceWalk(armed, stop, 35, 20)).toBe(armed)
})
