import type { ReactNode } from 'react'
import styles from './MessagePill.module.css'

type Props = {
  children: ReactNode
  tone?: 'status' | 'alert' // alert is read out at once; status politely
}

// A short cream message: form errors, "file too large", "sighting not saved".
export function MessagePill({ children, tone = 'alert' }: Props) {
  return (
    <p className={styles.pill} role={tone}>
      {children}
    </p>
  )
}
