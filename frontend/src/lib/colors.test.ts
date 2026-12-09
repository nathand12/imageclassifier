import { describe, expect, it, vi } from 'vitest'
import { COLOR_TABLE, NEUTRAL_THEME, getBirdTheme, getColorKey, themeStyle } from './colors'

// Contrast ratio of white text on a background, per WCAG.
function whiteContrast(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const [r, g, b] = channels.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return 1.05 / (luminance + 0.05)
}

describe('getBirdTheme', () => {
  it('gives the orange theme for the American Robin', () => {
    const theme = getBirdTheme({
      primary: ['brown', 'white'],
      accent: ['black', 'orange', 'red', 'rufous'],
    })
    expect(theme).toEqual({ deep: '#5A3A26', pop: '#B5501A', soft: '#F8E1D0', soft2: '#F6DCDD' })
  })

  it('prefers a tier 1 color over tier 2 and 3, wherever it appears', () => {
    const theme = getBirdTheme({ primary: ['black', 'brown'], accent: ['gray', 'blue'] })
    expect(theme.pop).toBe(COLOR_TABLE.blue.pop)
    // second color: next candidate by tier -> brown (tier 2)
    expect(theme.soft2).toBe(COLOR_TABLE.brown.soft)
  })

  it('falls back to tier 2, then tier 3', () => {
    expect(getBirdTheme({ primary: ['gray', 'buff'], accent: [] }).pop).toBe(COLOR_TABLE.buff.pop)
    expect(getBirdTheme({ primary: ['gray'], accent: ['black'] }).pop).toBe(COLOR_TABLE.black.pop)
  })

  it('uses white only as the second color', () => {
    const theme = getBirdTheme({ primary: ['white', 'black'], accent: ['gray'] })
    expect(theme.pop).toBe(COLOR_TABLE.gray.pop) // first tier 3 candidate (accent first)
    expect(theme.soft2).toBe(COLOR_TABLE.black.soft)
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
