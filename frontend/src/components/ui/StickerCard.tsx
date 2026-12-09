import type { ReactNode } from 'react'
import styles from './StickerCard.module.css'

type Props = {
  children: ReactNode
  tilt?: number // degrees, e.g. -1.5. Text cards are not tilted: leave it out.
  frame?: 'paper' | 'soft' | 'soft2' | 'cool' // the shade of the card's own background
  label?: string // small handwritten label at the top, e.g. "field guide pass"
  className?: string
}

// The big tilted card with a thick ink border: used for the bird, the photo, the sign-in form.
export function StickerCard({ children, tilt = 0, frame = 'paper', label, className }: Props) {
  return (
    <section
      className={`${styles.card} ${styles[frame]} ${className ?? ''}`}
      style={tilt ? { transform: `rotate(${tilt}deg)` } : undefined}
    >
      {label && <p className={styles.label}>{label}</p>}
      {children}
    </section>
  )
}
