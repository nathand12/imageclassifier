import type { ReactNode } from 'react'
import styles from './TextButton.module.css'

type Props = {
  children: ReactNode
  onClick?: () => void
  type?: 'button' | 'submit'
  disabled?: boolean
}

// A button that looks like a plain underlined link: "Choose another", "Undo", "Delete photo".
export function TextButton({ children, onClick, type = 'button', disabled }: Props) {
  return (
    <button type={type} className={styles.button} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  )
}
