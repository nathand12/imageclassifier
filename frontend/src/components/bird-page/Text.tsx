import type { ReactNode } from 'react'
import styles from './Text.module.css'

type Props = { heading?: string; children: ReactNode }

// A paragraph of a bird card, with an optional small heading above it.
export function Text({ heading, children }: Props) {
  return (
    <div>
      {heading && <h3 className={styles.heading}>{heading}</h3>}
      <p className={styles.text}>{children}</p>
    </div>
  )
}
