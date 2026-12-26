// Color names -> shades -> the four-color theme of a page.
// Pure functions only; they are covered by colors.test.ts.

import type { CSSProperties } from 'react'
import type { BirdColors } from '../types/api'
import type { BirdTheme, ColorKeyItem } from '../types/view'
import { KNOWN_BIRD_COLORS } from './knownBirdColors'

export type ColorName =
  | 'red'
  | 'orange'
  | 'rufous'
  | 'yellow'
  | 'green'
  | 'olive'
  | 'blue'
  | 'purple'
  | 'pink'
  | 'brown'
  | 'buff'
  | 'black'
  | 'gray'
  | 'white'

// Lower tier number = more colorful.
type ColorShades = {
  swatch: string // the true color, shown in the color key
  pop: string | null // the shades used for theming; white has none
  deep: string | null
  soft: string
  tier: 1 | 2 | 3 | 4
}

export const COLOR_TABLE: Record<ColorName, ColorShades> = {
  red: { swatch: '#C8323A', pop: '#B3262F', deep: '#5E1F26', soft: '#F6DCDD', tier: 1 },
  orange: { swatch: '#E07A3B', pop: '#B5501A', deep: '#5A3A26', soft: '#F8E1D0', tier: 1 },
  rufous: { swatch: '#B5522B', pop: '#A3401F', deep: '#5A2A16', soft: '#F3DED2', tier: 1 },
  yellow: { swatch: '#E8C33A', pop: '#8A6D00', deep: '#54440A', soft: '#FAF2D0', tier: 1 },
  green: { swatch: '#2E7D4F', pop: '#1F6B4A', deep: '#173F2E', soft: '#DCEDE3', tier: 1 },
  olive: { swatch: '#7B8440', pop: '#5F6B2A', deep: '#3A4219', soft: '#EBEED8', tier: 1 },
  blue: { swatch: '#4C86C6', pop: '#2F6BB0', deep: '#1F3F6B', soft: '#DCE8F5', tier: 1 },
  purple: { swatch: '#7B5EA7', pop: '#6A4C93', deep: '#3E2A5C', soft: '#E8E0F2', tier: 1 },
  pink: { swatch: '#E08AA6', pop: '#B0486A', deep: '#6B2A40', soft: '#F8DDE6', tier: 1 },
  brown: { swatch: '#7A4E33', pop: '#7A4E33', deep: '#4F2E1E', soft: '#EFE3D8', tier: 2 },
  buff: { swatch: '#E3C9A0', pop: '#8A6A2F', deep: '#5A4520', soft: '#F3EADB', tier: 2 },
  black: { swatch: '#1E2328', pop: '#2E3338', deep: '#2E3338', soft: '#E3E6E8', tier: 3 },
  gray: { swatch: '#8A939B', pop: '#4F5B66', deep: '#34404A', soft: '#E3E6E8', tier: 3 },
  white: { swatch: '#FFFFFF', pop: null, deep: null, soft: '#F1EFE8', tier: 4 },
}

// What a page uses when no bird color is known. global.css has the same four values.
export const NEUTRAL_THEME: BirdTheme = {
  deep: '#2F3A44',
  pop: '#3E4A56',
  soft: '#E6E9EC',
  soft2: '#F3EEDF',
}

const warned = new Set<string>()

// "Grey " -> "gray". Returns null for a name that is not in the table.
export function normalizeColorName(name: string): ColorName | null {
  const lower = name.trim().toLowerCase()
  const fixed = lower === 'grey' ? 'gray' : lower
  if (fixed in COLOR_TABLE) return fixed as ColorName
  if (import.meta.env.DEV && !warned.has(fixed)) {
    warned.add(fixed) // warn once per name, not once per bird
    console.warn(`Unknown bird color "${name}" ignored.`)
  }
  return null
}

// Known names only, no duplicates.
function known(names: string[]): ColorName[] {
  const result: ColorName[] = []
  for (const raw of names) {
    const name = normalizeColorName(raw)
    if (name && !result.includes(name)) result.push(name)
  }
  return result
}

// The most colorful name of a list; the earlier one when two are equal. White never wins.
function mostColorful(list: ColorName[]): ColorName | null {
  let best: ColorName | null = null
  for (const name of list) {
    if (name === 'white') continue
    if (!best || COLOR_TABLE[name].tier < COLOR_TABLE[best].tier) best = name
  }
  return best
}

// The page's main color and a second one.
// 1. A well-known bird has them set by hand.
// 2. The main color comes from the bird's primary colors; accents count only without those.
// 3. A mostly white bird stays neutral: no color would look like it.
function pickColors(colors: BirdColors, speciesId?: string | null): [ColorName, ColorName?] | null {
  const byHand = speciesId ? KNOWN_BIRD_COLORS[speciesId] : undefined
  if (byHand) return byHand
  const primary = known(colors.primary)
  const all = known([...colors.primary, ...colors.accent])
  const main = mostColorful(primary) ?? (primary.length === 0 ? mostColorful(all) : null)
  if (!main || (primary[0] === 'white' && COLOR_TABLE[main].tier > 1)) return null
  return [main, mostColorful(all.filter((name) => name !== main)) ?? undefined]
}

// The four shades of a bird's page.
export function getBirdTheme(
  colors: BirdColors | null | undefined,
  speciesId?: string | null,
): BirdTheme {
  const picked = colors ? pickColors(colors, speciesId) : null
  if (!picked) return NEUTRAL_THEME
  const [main, second] = picked
  const shades = COLOR_TABLE[main]
  return {
    deep: shades.deep ?? NEUTRAL_THEME.deep,
    pop: shades.pop ?? NEUTRAL_THEME.pop,
    soft: shades.pop ? shades.soft : NEUTRAL_THEME.soft,
    soft2: second ? COLOR_TABLE[second].soft : NEUTRAL_THEME.soft2,
  }
}

// The color key: every known color name once, primary first, with its true color.
export function getColorKey(colors: BirdColors | null | undefined): ColorKeyItem[] {
  if (!colors) return []
  const result: ColorKeyItem[] = []
  for (const raw of [...colors.primary, ...colors.accent]) {
    const name = normalizeColorName(raw)
    if (name && !result.some((item) => item.name === name)) {
      result.push({ name, swatch: COLOR_TABLE[name].swatch })
    }
  }
  return result
}

// Turns a theme into the four CSS variables a page sets on its root element.
// Spread the result into `style={...}` (see the README, "How bird colors reach the page").
export function themeStyle(theme: BirdTheme | null): CSSProperties {
  const t = theme ?? NEUTRAL_THEME
  return {
    '--bird-deep': t.deep,
    '--bird-pop': t.pop,
    '--bird-soft': t.soft,
    '--bird-soft2': t.soft2,
  } as CSSProperties
}
