import type { ReactNode } from 'react'
import { Link } from 'react-router'
import styles from './TextButton.module.css'

type Props = {
  to: string
  children: ReactNode
}

// A router link with the same look as TextButton, for "Create an account", "Back to Browse".
export function TextLink({ to, children }: Props) {
  return (
    <Link to={to} className={styles.button}>
      {children}
    </Link>
  )
}
