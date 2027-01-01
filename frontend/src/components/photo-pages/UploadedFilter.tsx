import { useState } from 'react'
import { dayOf } from '../../lib/format'
import {
  daysPeriod,
  periodOptions,
  wholeDays,
  writePeriod,
  type Period,
} from '../../lib/uploadTime'
import type { UploadBatch } from '../../types/api'
import styles from './PhotoSearchBar.module.css'

type Props = {
  period: Period | null
  uploads: UploadBatch[]
  onChange: (period: string | null) => void // as the address writes it
}

const CHOOSE = 'choose'

// Photos by the time they were uploaded: a day, one upload of that day, or any stretch of days.
export function UploadedFilter({ period, uploads, onChange }: Props) {
  const options = periodOptions(uploads)
  const value = period ? writePeriod(period) : ''
  const known = value === '' || options.some((option) => option.value === value)
  const [choosing, setChoosing] = useState(false)
  const days = period && wholeDays(period)
  const custom = choosing || (!known && days !== null)
  const today = dayOf(new Date())
  const first = days?.first ?? today
  const last = days?.last ?? today
  const choose = (from: string, to: string) => {
    if (from && to) onChange(writePeriod(daysPeriod(from, to)))
  }

  return (
    <>
      <label className={styles.field}>
        Uploaded
        <select
          className={styles.input}
          value={custom ? CHOOSE : value}
          onChange={({ target }) => {
            const chosen = target.value
            setChoosing(chosen === CHOOSE)
            if (chosen === CHOOSE) choose(first, last)
            else onChange(chosen || null)
          }}
        >
          <option value="">Any time</option>
          {!known && !custom && <option value={value}>This upload</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
          <option value={CHOOSE}>Choose dates…</option>
        </select>
      </label>
      {custom && (
        <>
          <label className={styles.field}>
            From
            <input
              className={styles.input}
              type="date"
              value={first}
              max={today}
              onChange={({ target }) => choose(target.value, last)}
            />
          </label>
          <label className={styles.field}>
            To
            <input
              className={styles.input}
              type="date"
              value={last}
              max={today}
              onChange={({ target }) => choose(first, target.value)}
            />
          </label>
        </>
      )}
    </>
  )
}
