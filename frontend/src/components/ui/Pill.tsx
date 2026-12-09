import type { ReactNode } from 'react'
import styles from './Pill.module.css'

type Props = {
  children: ReactNode
  selected?: boolean // true: bird color with white text
}

// A white rounded pill that holds one value. Not clickable: use PillButton for that.
export function Pill({ children, selected = false }: Props) {
  return <span className={`${styles.pill} ${selected ? styles.selected : ''}`}>{children}</span>
}
