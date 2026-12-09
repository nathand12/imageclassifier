import { describe, expect, it } from 'vitest'
import type { RecentBird } from '../types/view'
import { MAX_TABS, arrangeTabs, pickTabs } from './pickTabs'

const bird = (n: number): RecentBird => ({ id: `b${n}`, name: `Bird ${n}`, pop: '#111111' })
const recent = Array.from({ length: 35 }, (_, i) => bird(i + 1))
const named = (...names: string[]): RecentBird[] =>
  names.map((name) => ({ id: name.toLowerCase(), name, pop: '#111111' }))

describe('pickTabs', () => {
  it('takes the 30 opened most recently, newest first', () => {
    const ids = pickTabs(recent, null).map((b) => b.id)
    expect(MAX_TABS).toBe(30)
    expect(ids).toHaveLength(30)
    expect(ids.slice(0, 3)).toEqual(['b1', 'b2', 'b3'])
    expect(ids[29]).toBe('b30')
  })

  it('takes all of them when there are fewer than 30', () => {
    expect(pickTabs(recent.slice(0, 9), null)).toHaveLength(9)
  })

  it('puts the open bird first, even from outside the 30', () => {
    const ids = pickTabs(recent, 'b33').map((b) => b.id)
    expect(ids).toHaveLength(30)
    expect(ids.slice(0, 2)).toEqual(['b33', 'b1'])
    expect(ids).not.toContain('b30')
  })

  it('ignores an open bird that is not in the list', () => {
    expect(pickTabs(recent.slice(0, 3), 'nope').map((b) => b.id)).toEqual(['b1', 'b2', 'b3'])
  })
})

describe('arrangeTabs', () => {
  it('puts the newest in the full tabs and the rest in the stack, each by name', () => {
    const newestFirst = named('Wren', 'Crow', 'Robin', 'Zebra Finch', 'Avocet', 'Mallard')
    expect(arrangeTabs(newestFirst, 3).map((b) => b.name)).toEqual([
      'Crow',
      'Robin',
      'Wren',
      'Avocet',
      'Mallard',
      'Zebra Finch',
    ])
  })

  it('is all alphabetical when everything fits', () => {
    const newestFirst = named('Wren', 'Crow', 'Robin')
    expect(arrangeTabs(newestFirst, 3).map((b) => b.name)).toEqual(['Crow', 'Robin', 'Wren'])
  })

  it('does not change the list it was given', () => {
    const newestFirst = named('Wren', 'Crow')
    arrangeTabs(newestFirst, 2)
    expect(newestFirst[0].name).toBe('Wren')
  })
})
