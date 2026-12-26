import type { ReactNode } from 'react'
import styles from './PageColumns.module.css'

type Props = {
  left: ReactNode // the main column; its first card grows to fill the page
  right: ReactNode // the cards beside it: put them in a fragment, they stack
  footer?: ReactNode // full width under both columns
}

// Two columns that fill the page. Without room for both they stack, left column first.
export function PageColumns({ left, right, footer }: Props) {
  return (
    <>
      <div className={styles.columns}>
        <div className={`${styles.column} ${styles.left}`}>{left}</div>
        <div className={`${styles.column} ${styles.right}`}>{right}</div>
      </div>
      {footer && <div>{footer}</div>}
    </>
  )
}
