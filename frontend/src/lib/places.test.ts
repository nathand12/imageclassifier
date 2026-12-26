import { expect, it } from 'vitest'
import { PROVINCES, REGIONS, STATES, foundIn, placeName, statesOf } from './places'

it('knows every state and province once, and regions made only of them', () => {
  const codes = [...STATES, ...PROVINCES].map((p) => p.value)
  expect(STATES).toHaveLength(50)
  expect(new Set(codes).size).toBe(codes.length)
  for (const region of REGIONS) for (const state of region.states) expect(codes).toContain(state)
})

it('turns a choice into state codes, and nonsense into none', () => {
  expect(statesOf('west-coast')).toEqual(['CA', 'OR', 'WA'])
  expect(statesOf('OH')).toEqual(['OH'])
  expect(statesOf('XX')).toEqual([])
  expect(statesOf('')).toEqual([])
  expect(placeName('east-coast')).toBe('East Coast')
})

it('says where a bird is seen', () => {
  expect(foundIn(['OH', 'AZ', 'ON'])).toBe(
    'Regularly seen in 2 US states and 1 Canadian province: Arizona, Ohio, Ontario.',
  )
  expect(foundIn([])).toBeNull()
})
