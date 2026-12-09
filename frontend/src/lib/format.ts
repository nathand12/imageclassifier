// Turns raw numbers and words into the strings the screen shows.
// Pure functions; format.test.ts has the robin's numbers.

import type { MinMax } from '../types/api'

const IN_PER_CM = 1 / 2.54
const OZ_PER_G = 1 / 28.349523125
const LB_PER_G = 1 / 453.59237
const EN_DASH = '–'

// Rounds to `digits` decimals and drops a trailing ".0": 11.02 -> "11", 9.055 -> "9.1".
function trim(value: number, digits = 1): string {
  return String(Number(value.toFixed(digits)))
}

// "9.1–11 in (23–28 cm)": inches first, then centimeters. One number when min equals max.
export function formatLength(range: MinMax | null): string | null {
  if (!range) return null
  if (range.min === range.max) {
    return `${trim(range.min * IN_PER_CM)} in (${trim(range.min)} cm)`
  }
  const inches = `${trim(range.min * IN_PER_CM)}${EN_DASH}${trim(range.max * IN_PER_CM)}`
  const cm = `${trim(range.min)}${EN_DASH}${trim(range.max)}`
  return `${inches} in (${cm} cm)`
}

// "2.8 oz (78.5 g)" under 454 g, "2.2 lb (1 kg)" above.
export function formatWeight(grams: number | null): string | null {
  if (grams === null) return null
  if (grams < 454) return `${trim(grams * OZ_PER_G)} oz (${trim(grams)} g)`
  const metric = grams >= 1000 ? `${trim(grams / 1000, 2)} kg` : `${trim(grams)} g`
  return `${trim(grams * LB_PER_G)} lb (${metric})`
}

// Three significant figures with a word: 561290332 -> "561 million", 1.2e9 -> "1.2 billion".
// Below 1,000 the number is shown as it is.
export function formatBigNumber(value: number): string {
  if (value < 1000) return String(Math.round(value))
  const units: [number, string][] = [
    [1e3, 'thousand'],
    [1e6, 'million'],
    [1e9, 'billion'],
    [1e12, 'trillion'],
  ]
  let index = units.findIndex(([size]) => value < size * 1000)
  if (index === -1) index = units.length - 1
  let scaled = Number((value / units[index][0]).toPrecision(3))
  if (scaled >= 1000 && index < units.length - 1) {
    index += 1 // 999,999 rounds up to "1 million", not "1000 thousand"
    scaled = Number((value / units[index][0]).toPrecision(3))
  }
  return `${scaled} ${units[index][1]}`
}

// "About 561 million worldwide".
export function formatPopulation(estimate: number | null, scope: string | null): string | null {
  if (estimate === null) return null
  const where = !scope ? '' : scope.toLowerCase() === 'global' ? ' worldwide' : ` (${scope})`
  return `About ${formatBigNumber(estimate)}${where}`
}

export function capitalizeFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// "Stable, +0.07% a year (1966–2023)". Parts that are missing are left out.
export function formatTrend(
  trend: { label: string | null; pct_per_year: number | null; period: string | null } | null,
): string | null {
  if (!trend) return null
  const percent =
    trend.pct_per_year === null
      ? null
      : `${trend.pct_per_year >= 0 ? '+' : '-'}${Math.abs(trend.pct_per_year).toFixed(2)}% a year`
  const first = [trend.label ? capitalizeFirst(trend.label) : null, percent]
    .filter(Boolean)
    .join(', ')
  const period = trend.period ? `(${trend.period.replace('-', EN_DASH)})` : ''
  const text = [first, period].filter(Boolean).join(' ')
  return text || null
}

// "about 13 days". Rounds to a whole number.
export function formatDays(days: number): string {
  const rounded = Math.round(days)
  return `about ${rounded} ${rounded === 1 ? 'day' : 'days'}`
}

export function formatYears(years: number): string {
  const rounded = Math.round(years)
  return `${rounded} ${rounded === 1 ? 'year' : 'years'}`
}

// ecology.diet -> plain words.
const DIET_WORDS: Record<string, string> = {
  invertivore: 'insects and other invertebrates',
  frugivore: 'fruit',
  granivore: 'seeds',
  nectarivore: 'nectar',
  'herbivore terrestrial': 'plants',
  'herbivore aquatic': 'water plants',
  vertivore: 'small animals',
  'aquatic predator': 'fish and other water animals',
  scavenger: 'carrion',
  omnivore: 'a mix of plants and animals',
}

// "Omnivore; mostly insects and other invertebrates". Unknown values are shown as given, lowercase.
export function describeDiet(trophicLevel: string | null, diet: string | null): string | null {
  const words = diet ? (DIET_WORDS[diet.trim().toLowerCase()] ?? diet.trim().toLowerCase()) : null
  if (trophicLevel && words)
    return `${capitalizeFirst(trophicLevel.toLowerCase())}; mostly ${words}`
  if (words) return `Mostly ${words}`
  if (trophicLevel) return capitalizeFirst(trophicLevel.toLowerCase())
  return null
}

// "Mar 14, 2026". Uses the date part of the text as written, so a camera time
// without a time zone is not shifted.
export function formatDate(iso: string): string {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return iso
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ]
  return `${months[Number(match[2]) - 1]} ${Number(match[3])}, ${match[1]}`
}

// Cuts a name to `max` characters with an ellipsis (side tabs use 14).
export function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`
}

// Long text gets a "Show more" button. This guesses from the length, because
// the real line count depends on the screen width.
export function isLongText(text: string, limit = 240): boolean {
  return text.length > limit
}
