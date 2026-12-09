import type { ReactNode } from 'react'
import styles from './StickyNote.module.css'

type Props = { children: ReactNode }

// The tilted cream note on the dashboard.
export function StickyNote({ children }: Props) {
  return <p className={styles.note}>{children}</p>
}
