import { formatDay } from '../../lib/format'
import type { ReviewDay } from '../../types/api'
import { Select } from '../ui/Select'
import styles from './Review.module.css'

type Props = {
  day: string | null // only photos identified on this day
  days: ReviewDay[] // to choose from
  onDay: (day: string | null) => void
}

export function DayFilter({ day, days, onDay }: Props) {
  const options = days.map((each) => ({
    value: each.day,
    label: `${formatDay(each.day)} (${each.birds === 1 ? '1 bird' : `${each.birds} birds`})`,
  }))
  // The chosen day stays in the list after its last bird.
  if (day && !days.some((each) => each.day === day)) {
    options.unshift({ value: day, label: formatDay(day) })
  }
  return (
    <div className={styles.day}>
      <Select
        label="Identified"
        value={day ?? ''}
        options={[{ value: '', label: 'Any day' }, ...options]}
        onChange={(value) => onDay(value || null)}
      />
    </div>
  )
}
