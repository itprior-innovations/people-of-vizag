import { expect, it } from 'vitest'
import { qualityDrop } from './frameBudget'
it('ignores incomplete windows and stable speeds', () => {
  expect(qualityDrop(1, 1500)).toBe(0)
  expect(qualityDrop(60, 2000)).toBe(0)
})
it('steps down for slow rendering and falls back immediately for extreme stalls', () => {
  expect(qualityDrop(40, 2000)).toBe(1)
  expect(qualityDrop(1, 3000)).toBe(2)
})
