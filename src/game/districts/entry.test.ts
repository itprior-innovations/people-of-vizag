import { describe, expect, it } from 'vitest'
import { DISTRICTS } from './registry'
import { entryTitle, resolveDistrict } from './entry'

describe('district entry', () => {
  it('keeps normal guest entry at RK Beach and names the whole-city arrival accurately', () => {
    expect(resolveDistrict(null)).toBe('rkbeach')
    expect(resolveDistrict('typo')).toBe('rkbeach')
    expect(entryTitle('rkbeach')).toBe('RK BEACH')
    expect(entryTitle('cityvizag')).toBe('VIZAG CITY · JAGADAMBA JUNCTION')
  })
  it('uses the same supported mapping for each built destination', () => {
    for (const district of DISTRICTS.filter((d) => d.built)) expect(resolveDistrict(district.id)).toBe(district.id)
  })
})
