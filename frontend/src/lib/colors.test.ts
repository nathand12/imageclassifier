import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { COLOR_TABLE, NEUTRAL_THEME, getBirdTheme, getColorKey, themeStyle } from './colors'
import { KNOWN_BIRD_COLORS } from './knownBirdColors'

// Contrast ratio of white text on a background, per WCAG.
function whiteContrast(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const [r, g, b] = channels.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return 1.05 / (luminance + 0.05)
}

describe('getBirdTheme', () => {
  it('uses the most colorful primary color, never an accent', () => {
    // The Northern Cardinal's data: yellow is only its young bird's bill.
    const theme = getBirdTheme({ primary: ['brown', 'red'], accent: ['yellow', 'black'] })
    expect(theme.pop).toBe(COLOR_TABLE.red.pop)
    expect(theme.soft2).toBe(COLOR_TABLE.yellow.soft)
  })

  it('uses the accents only when there is no primary color', () => {
    expect(getBirdTheme({ primary: [], accent: ['gray', 'blue'] }).pop).toBe(COLOR_TABLE.blue.pop)
  })

  it('uses the colors set by hand for a well-known bird', () => {
    const data = { primary: ['brown', 'red'], accent: ['gray', 'blue', 'orange'] }
    expect(getBirdTheme(data, 'sialia_sialis').pop).toBe(COLOR_TABLE.blue.pop)
    expect(getBirdTheme(data, 'some_other_bird').pop).toBe(COLOR_TABLE.red.pop)
  })

  it('names only birds and colors that exist in the hand-set list', () => {
    const file = JSON.parse(readFileSync('../species-data/output/species_info.json', 'utf8')) as {
      species: { id: string }[]
    }
    const ids = new Set(file.species.map((bird) => bird.id))
    expect(Object.keys(KNOWN_BIRD_COLORS).filter((id) => !ids.has(id))).toEqual([])
  })

  it('keeps a white bird neutral', () => {
    const swan = { primary: ['yellow', 'black'], accent: ['pink', 'white'] }
    expect(getBirdTheme(swan, 'cygnus_columbianus')).toEqual(NEUTRAL_THEME)
    expect(getBirdTheme({ primary: ['white', 'gray'], accent: ['orange'] })).toEqual(NEUTRAL_THEME)
  })

  it('falls back to tier 2, then tier 3', () => {
    expect(getBirdTheme({ primary: ['gray', 'buff'], accent: [] }).pop).toBe(COLOR_TABLE.buff.pop)
    expect(getBirdTheme({ primary: ['gray', 'black'], accent: [] }).pop).toBe(COLOR_TABLE.gray.pop)
  })

  it('never uses white as the main color', () => {
    const theme = getBirdTheme({ primary: ['white', 'blue'], accent: ['gray'] })
    expect(theme.pop).toBe(COLOR_TABLE.blue.pop)
    const onlyWhite = getBirdTheme({ primary: ['white'], accent: [] })
    expect(onlyWhite).toEqual(NEUTRAL_THEME)
  })

  it('drops unknown names, treats grey as gray, ignores case and spaces', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(getBirdTheme({ primary: [' Grey '], accent: ['chartreuse'] }).pop).toBe(
      COLOR_TABLE.gray.pop,
    )
    expect(getBirdTheme({ primary: ['chartreuse'], accent: [] })).toEqual(NEUTRAL_THEME)
  })

  it('gives the neutral theme for empty or missing colors', () => {
    expect(getBirdTheme({ primary: [], accent: [] })).toEqual(NEUTRAL_THEME)
    expect(getBirdTheme(null)).toEqual(NEUTRAL_THEME)
  })

  it('keeps the neutral soft2 when there is only one color', () => {
    expect(getBirdTheme({ primary: ['red'], accent: [] }).soft2).toBe(NEUTRAL_THEME.soft2)
  })

  it('has at least 4.5:1 contrast for white text on every pop and deep shade', () => {
    for (const [name, shades] of Object.entries(COLOR_TABLE)) {
      for (const value of [shades.pop, shades.deep]) {
        if (value) expect(whiteContrast(value), `${name} ${value}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})

describe('getColorKey', () => {
  it('lists primary first, known names only, once each', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const key = getColorKey({ primary: ['brown', 'white'], accent: ['white', 'iridescent', 'red'] })
    expect(key.map((item) => item.name)).toEqual(['brown', 'white', 'red'])
    expect(key[0].swatch).toBe('#7A4E33')
  })
})

describe('themeStyle', () => {
  it('sets the four bird variables', () => {
    const style = themeStyle(NEUTRAL_THEME) as Record<string, string>
    expect(style['--bird-pop']).toBe(NEUTRAL_THEME.pop)
    expect(Object.keys(style)).toHaveLength(4)
  })
})
