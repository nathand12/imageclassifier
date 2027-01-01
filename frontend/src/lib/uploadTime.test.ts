import { describe, expect, it } from 'vitest'
import { daysPeriod, isIn, periodOptions, readPeriod, wholeDays, writePeriod } from './uploadTime'

const noon = (day: number, minute = 0) => new Date(2026, 4, day, 12, minute).toISOString()

describe('uploadTime', () => {
  it('reads what it writes, and nothing else', () => {
    const period = daysPeriod('2026-05-01', '2026-05-03')
    expect(readPeriod(writePeriod(period))).toEqual(period)
    expect(wholeDays(period)).toEqual({ first: '2026-05-01', last: '2026-05-03' })
    expect(daysPeriod('2026-05-03', '2026-05-01')).toEqual(period) // the wrong way round
    for (const text of [null, '', 'x..y', period.from, `${period.to}..${period.from}`]) {
      expect(readPeriod(text)).toBeNull()
    }
  })

  it('knows what lies in a period', () => {
    const day = daysPeriod('2026-05-01')
    expect([isIn(day, noon(1)), isIn(day, day.from), isIn(day, day.to)]).toEqual([
      true,
      true,
      false,
    ])
    expect(wholeDays({ from: noon(1), to: noon(2) })).toBeNull()
  })

  it('lists the days, and the uploads of a day with several', () => {
    const labels = periodOptions([
      { from: noon(2, 30), to: noon(2, 35), photos: 4 },
      { from: noon(2), to: noon(2, 1), photos: 1 },
      { from: noon(1), to: noon(1, 1), photos: 3 },
    ]).map((option) => option.label.trim())
    expect(labels).toHaveLength(4)
    expect(labels[0]).toBe('May 2, 2026 (5 photos)')
    expect(labels[1]).toMatch(/^12:30.* to 12:34.* \(4 photos\)$/)
    expect(labels[2]).toMatch(/^12:00\D*\(1 photo\)$/)
    expect(labels[3]).toBe('May 1, 2026 (3 photos)')
  })
})
