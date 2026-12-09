import type { ReactNode } from 'react'
import styles from './PageColumns.module.css'

type Props = {
  left: ReactNode // the first column: put the cards in a fragment, they stack
  right: ReactNode
  footer?: ReactNode // full width under both columns
}

// Two columns of cards. Under about 600 px of room they stack, left column first.
export function PageColumns({ left, right, footer }: Props) {
  return (
    <div className={styles.wrap}>
      <div className={styles.columns}>
        <div className={styles.column}>{left}</div>
        <div className={styles.column}>{right}</div>
      </div>
      {footer && <div className={styles.footer}>{footer}</div>}
    </div>
  )
}
