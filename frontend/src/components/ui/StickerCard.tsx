import type { ReactNode } from 'react'
import styles from './StickerCard.module.css'

type Props = {
  children: ReactNode
  frame?: 'paper' | 'soft' | 'soft2' | 'cool' // the shade of the card's own background
  label?: string // small handwritten label at the top, e.g. "field guide pass"
  className?: string
}

// The big card with a thick ink border: used for the bird, the photo, the sign-in form.
export function StickerCard({ children, frame = 'paper', label, className }: Props) {
  return (
    <section className={`${styles.card} ${styles[frame]} ${className ?? ''}`}>
      {label && <p className={styles.label}>{label}</p>}
      {children}
    </section>
  )
}
