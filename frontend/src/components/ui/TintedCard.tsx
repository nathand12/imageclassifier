import type { ReactNode } from 'react'
import styles from './TintedCard.module.css'

export type TintShade = 'soft' | 'soft2' | 'cool' | 'deep' | 'slate'

type Props = {
  shade: TintShade // soft / soft2 / deep use the bird's colors; cool / slate are always neutral
  label?: string // small spaced-capitals label, e.g. "ABOUT"
  children: ReactNode
  className?: string
}

// A flat card with a faint border, tinted by `shade`. `deep` and `slate` have white text.
export function TintedCard({ shade, label, children, className }: Props) {
  return (
    <section className={`${styles.card} ${styles[shade]} ${className ?? ''}`}>
      {label && <h2 className={styles.label}>{label}</h2>}
      {children}
    </section>
  )
}
