import { BirdCard } from './BirdCard'
import type { BirdCardData } from './BirdCard'
import styles from './BirdCardGrid.module.css'

type Props = { birds: BirdCardData[]; label: string }

// A responsive grid of BirdCards: at least 220 px wide each, fewer columns on a phone.
export function BirdCardGrid({ birds, label }: Props) {
  return (
    <ul className={styles.grid} aria-label={label}>
      {birds.map((bird) => (
        <li key={bird.id}>
          <BirdCard bird={bird} />
        </li>
      ))}
    </ul>
  )
}
