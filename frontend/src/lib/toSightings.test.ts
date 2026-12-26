import { expect, it } from 'vitest'
import { toSightings } from './toSightings'

it('keys rows by species id and takes the pop shade from the colors', () => {
  const result = toSightings([
    {
      species_id: 'turdus_migratorius',
      name: 'American Robin',
      count: 3,
      manual_count: 1,
      first_seen: '2027-01-18T07:41:12Z',
      last_seen: '2027-01-20T18:04:11Z',
      colors: { primary: ['brown'], accent: ['orange'] },
    },
  ])
  expect(result.turdus_migratorius).toEqual({
    count: 3,
    manualCount: 1,
    name: 'American Robin',
    pop: '#A3401F',
    firstSeen: '2027-01-18T07:41:12Z',
    lastSeen: '2027-01-20T18:04:11Z',
    photo: null,
  })
})
