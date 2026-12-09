import type { ReactNode } from 'react'
import styles from './DarkCard.module.css'

type Props = {
  label?: string // small spaced-capitals label
  children: ReactNode // text is white and handwritten
  tilt?: number
}

// The always-neutral dark card (slate) with white handwritten text. For the bird-colored
// dark card use <TintedCard shade="deep">.
export function DarkCard({ label, children, tilt = 0 }: Props) {
  return (
    <section className={styles.card} style={tilt ? { transform: `rotate(${tilt}deg)` } : undefined}>
      {label && <h2 className={styles.label}>{label}</h2>}
      <div className={styles.text}>{children}</div>
    </section>
  )
}
