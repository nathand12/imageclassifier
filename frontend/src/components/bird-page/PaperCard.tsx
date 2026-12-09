import type { ReactNode } from 'react'
import styles from './PaperCard.module.css'

type Props = {
  heading: string
  bordered?: boolean // a faint border (nesting card, your photos); otherwise plain text on paper
  caps?: boolean // heading as a small spaced-capitals label instead of a card heading
  children: ReactNode
}

// A neutral, untilted card for the cards that use no bird color.
export function PaperCard({ heading, bordered = false, caps = false, children }: Props) {
  return (
    <section className={`${styles.card} ${bordered ? styles.bordered : ''}`}>
      <h2 className={caps ? styles.label : styles.heading}>{heading}</h2>
      {children}
    </section>
  )
}
