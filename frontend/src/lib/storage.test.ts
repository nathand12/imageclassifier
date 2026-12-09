import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_RECENT, RECENT_KEY, clearRecent, loadRecent, saveRecent } from './storage'

const robin = { id: 'turdus_migratorius', name: 'American Robin', pop: '#B5501A' }

beforeEach(() => window.localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('recent birds', () => {
  it('round trips', () => {
    saveRecent([robin])
    expect(loadRecent()).toEqual([robin])
  })

  it('starts empty when the saved text is not valid JSON', () => {
    window.localStorage.setItem(RECENT_KEY, '{oops')
    expect(loadRecent()).toEqual([])
  })

  it('drops invalid entries and duplicates, and keeps at most 30', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `b${i}`, name: `B${i}`, pop: '#000' }))
    window.localStorage.setItem(
      RECENT_KEY,
      JSON.stringify([robin, robin, { id: 5 }, 'text', ...many]),
    )
    const loaded = loadRecent()
    expect(MAX_RECENT).toBe(30)
    expect(loaded).toHaveLength(30)
    expect(loaded[0]).toEqual(robin)
    expect(loaded.filter((b) => b.id === robin.id)).toHaveLength(1)
  })

  it('saves at most 30', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `b${i}`, name: `B${i}`, pop: '#000' }))
    saveRecent(many)
    expect(JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')).toHaveLength(30)
  })

  it('clears', () => {
    saveRecent([robin])
    clearRecent()
    expect(loadRecent()).toEqual([])
  })

  it('does not crash when storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(loadRecent()).toEqual([])
    expect(() => saveRecent([robin])).not.toThrow()
  })
})
