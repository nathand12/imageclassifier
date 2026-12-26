import { describe, expect, it } from 'vitest'
import {
  describeDiet,
  formatBigNumber,
  formatDate,
  formatDays,
  formatLength,
  formatPopulation,
  formatTrend,
  formatWeight,
  formatYears,
  isLongText,
  truncate,
} from './format'

describe('formatLength', () => {
  it('shows inches first, then centimeters, with an en dash', () => {
    expect(formatLength({ min: 23, max: 28 })).toBe('9.1–11 in (23–28 cm)')
    expect(formatLength({ min: 31, max: 41 })).toBe('12.2–16.1 in (31–41 cm)')
  })
  it('shows one number when min equals max', () => {
    expect(formatLength({ min: 25.4, max: 25.4 })).toBe('10 in (25.4 cm)')
  })
  it('gives null for null', () => expect(formatLength(null)).toBeNull())
})

describe('formatWeight', () => {
  it('uses ounces and grams under 454 g', () => {
    expect(formatWeight(78.5)).toBe('2.8 oz (78.5 g)')
  })
  it('uses pounds above, with grams or kilograms', () => {
    expect(formatWeight(500)).toBe('1.1 lb (500 g)')
    expect(formatWeight(2268)).toBe('5 lb (2.27 kg)')
  })
  it('gives null for null', () => expect(formatWeight(null)).toBeNull())
})

describe('formatBigNumber and formatPopulation', () => {
  it('uses three significant figures and a word', () => {
    expect(formatBigNumber(561290332)).toBe('561 million')
    expect(formatBigNumber(1.234e9)).toBe('1.23 billion')
    expect(formatBigNumber(48000)).toBe('48,000')
    expect(formatBigNumber(1254)).toBe('1,250')
    expect(formatBigNumber(950)).toBe('950')
    expect(formatBigNumber(999999)).toBe('1 million')
  })
  it('adds About and the scope', () => {
    const range = { low: 100e6, high: 1.5e9 }
    expect(formatPopulation(561290332, range, 'global')).toBe('About 561 million worldwide')
    expect(formatPopulation(1200, { low: 1000, high: 1500 }, null)).toBe('About 1,200')
    expect(formatPopulation(null, range, 'global')).toBeNull()
  })
  it('shows no number when the estimate is too rough', () => {
    // The California Condor: "about 94,200" on paper, a few hundred in the wild.
    expect(formatPopulation(94200, { low: 600, high: 4e6 }, 'global')).toBeNull()
    expect(formatPopulation(94200, null, 'global')).toBeNull()
  })
})

describe('formatTrend', () => {
  it('formats the robin trend', () => {
    expect(formatTrend({ label: 'stable', pct_per_year: 0.067, period: '1966-2023' })).toBe(
      'Stable, +0.07% a year (1966–2023)',
    )
  })
  it('does not call a change of 1% a year or more stable', () => {
    expect(formatTrend({ label: 'stable', pct_per_year: -1.119, period: '1966-2023' })).toBe(
      'No clear change (1966–2023)',
    )
  })
  it('shows a minus sign and leaves out missing parts', () => {
    expect(formatTrend({ label: 'declining', pct_per_year: -1.5, period: null })).toBe(
      'Declining, -1.50% a year',
    )
    expect(formatTrend({ label: null, pct_per_year: null, period: null })).toBeNull()
    expect(formatTrend(null)).toBeNull()
  })
})

describe('days, years, diet, dates, text', () => {
  it('rounds days and years', () => {
    expect(formatDays(13.4)).toBe('about 13 days')
    expect(formatYears(17)).toBe('17 years')
  })
  it('describes the diet in plain words', () => {
    expect(describeDiet('Omnivore', 'Invertivore')).toBe('Mostly insects and other invertebrates')
    expect(describeDiet('Herbivore', 'Omnivore')).toBe('A mix of plants and animals')
    expect(describeDiet('Herbivore', null)).toBe('Herbivore')
    expect(describeDiet(null, 'Mystery eater')).toBe('Mostly mystery eater')
    expect(describeDiet(null, null)).toBeNull()
  })
  it('formats dates from the text as written', () => {
    expect(formatDate('2027-01-18T07:41:12')).toBe('Jan 18, 2027')
    expect(formatDate('2027-01-20T18:04:11Z')).toBe('Jan 20, 2027')
  })
  it('truncates with an ellipsis', () => {
    expect(truncate('Short', 14)).toBe('Short')
    expect(truncate('Yellow-rumped Warbler', 14)).toBe('Yellow-rumped…')
  })
  it('knows long text', () => {
    expect(isLongText('a'.repeat(300))).toBe(true)
    expect(isLongText('short')).toBe(false)
  })
})
