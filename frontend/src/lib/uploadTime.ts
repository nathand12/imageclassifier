// A stretch of time in which photos were uploaded, as the address writes it: "FROM..TO", two
// moments. FROM is included, TO is not.

import type { UploadBatch } from '../types/api'
import { dayOf, formatDay } from './format'

export type Period = { from: string; to: string }

export function readPeriod(text: string | null): Period | null {
  const [from, to, more] = text?.split('..') ?? []
  const good = more === undefined && from && to && Date.parse(from) < Date.parse(to)
  return good ? { from, to } : null
}

export const writePeriod = ({ from, to }: Period): string => `${from}..${to}`

export const isIn = ({ from, to }: Period, moment: string): boolean =>
  Date.parse(moment) >= Date.parse(from) && Date.parse(moment) < Date.parse(to)

// From the start of one of the user's own days ("2026-12-30") to the end of another.
export function daysPeriod(first: string, last = first): Period {
  const start = (day: string, plus: number) => {
    const [year, month, date] = day.split('-').map(Number)
    return new Date(year, month - 1, date + plus).toISOString()
  }
  return first <= last
    ? { from: start(first, 0), to: start(last, 1) }
    : { from: start(last, 0), to: start(first, 1) }
}

// The days a period covers when it is made of whole days, else null.
export function wholeDays(period: Period): { first: string; last: string } | null {
  const first = dayOf(new Date(period.from))
  const last = dayOf(new Date(Date.parse(period.to) - 1))
  const same = daysPeriod(first, last)
  const equal = (a: string, b: string) => Date.parse(a) === Date.parse(b)
  return equal(same.from, period.from) && equal(same.to, period.to) ? { first, last } : null
}

const clock = (moment: number) =>
  new Date(moment).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const photosText = (count: number) => (count === 1 ? '1 photo' : `${count} photos`)

// Every day with uploads, and below a day with several the time of each.
export function periodOptions(uploads: UploadBatch[]): { value: string; label: string }[] {
  const days = new Map<string, UploadBatch[]>()
  for (const upload of uploads) {
    const day = dayOf(new Date(upload.from))
    days.set(day, [...(days.get(day) ?? []), upload])
  }
  return [...days].flatMap(([day, batches]) => {
    const total = batches.reduce((sum, batch) => sum + batch.photos, 0)
    const whole = {
      value: writePeriod(daysPeriod(day)),
      label: `${formatDay(day)} (${photosText(total)})`,
    }
    if (batches.length === 1) return [whole]
    const times = batches.map((batch) => {
      const [from, to] = [clock(Date.parse(batch.from)), clock(Date.parse(batch.to) - 1)]
      return {
        value: writePeriod(batch),
        label: `\u00a0\u00a0\u00a0${from === to ? from : `${from} to ${to}`} (${photosText(batch.photos)})`,
      }
    })
    return [whole, ...times]
  })
}
