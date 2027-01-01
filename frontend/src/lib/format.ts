// Turns raw numbers and words into the strings the screen shows.
// Pure functions; format.test.ts has the robin's numbers.

import type { Units } from './preferences'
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

// Three significant figures, with a word from a million up: 1254 -> "1,250",
// 561290332 -> "561 million", 1.2e9 -> "1.2 billion".
export function formatBigNumber(value: number): string {
  const rounded = value < 1000 ? Math.round(value) : Number(value.toPrecision(3))
  if (rounded < 1e6) return rounded.toLocaleString('en-US')
  const units: [number, string][] = [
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

// The worldwide estimates are rough. When the high end of the range is more than this many
// times the low end, one number would mislead, so none is shown.
const MAX_POPULATION_SPREAD = 20

// "About 561 million worldwide".
export function formatPopulation(
  estimate: number | null,
  range: { low: number; high: number } | null,
  scope: string | null,
): string | null {
  if (estimate === null || !range || range.low <= 0) return null
  if (range.high / range.low > MAX_POPULATION_SPREAD) return null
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
  const { label, pct_per_year: change } = trend
  // "Stable" here means that the survey could not tell up from down. Beside a change of 1% a
  // year or more it would read as a contradiction.
  const unclear = label?.toLowerCase() === 'stable' && change !== null && Math.abs(change) >= 1
  const percent =
    change === null || unclear
      ? null
      : `${change >= 0 ? '+' : '-'}${Math.abs(change).toFixed(2)}% a year`
  const word = unclear ? 'No clear change' : label ? capitalizeFirst(label) : null
  const first = [word, percent].filter(Boolean).join(', ')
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

// "Mostly insects and other invertebrates". Unknown values are shown as given, lowercase.
// The trophic level is used only when the diet is missing: the two often disagree.
export function describeDiet(trophicLevel: string | null, diet: string | null): string | null {
  const words = diet ? (DIET_WORDS[diet.trim().toLowerCase()] ?? diet.trim().toLowerCase()) : null
  if (words?.startsWith('a mix')) return capitalizeFirst(words)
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

// Sizes are written as "9.1–11 in (23–28 cm)". Keeps the half the user wants to see.
export function inUnits(text: string, units: Units): string {
  const both = /^(.*) \((.*)\)$/.exec(text)
  if (!both || units === 'both') return text
  return units === 'us' ? both[1] : both[2]
}

// The user's own day of a moment: "2026-12-31".
export function dayOf(moment: Date): string {
  const two = (value: number) => String(value).padStart(2, '0')
  return `${moment.getFullYear()}-${two(moment.getMonth() + 1)}-${two(moment.getDate())}`
}

// "Today", "Yesterday" or "Dec 26, 2026" for a day from dayOf.
export function formatDay(day: string, now = new Date()): string {
  if (day === dayOf(now)) return 'Today'
  const before = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  return day === dayOf(before) ? 'Yesterday' : formatDate(day)
}
