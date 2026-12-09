import type { ReactNode } from 'react'
import styles from './Pill.module.css'

type Props = {
  children: ReactNode
  onClick: () => void
  selected?: boolean // when given, the button is a toggle and gets aria-pressed
  tone?: 'pop' | 'slate' // color of the selected state: bird color or neutral slate
  disabled?: boolean
  role?: 'tab' // set to "tab" inside a tablist (then aria-selected is used)
}

// A clickable pill: filter choices, habitat tabs, "Pick another".
export function PillButton({ children, onClick, selected, tone = 'pop', disabled, role }: Props) {
  const isOn = selected === true
  const className = `${styles.pill} ${styles.button} ${isOn ? (tone === 'slate' ? styles.selectedSlate : styles.selected) : ''}`
  return (
    <button
      type="button"
      className={className}
      onClick={onClick}
      disabled={disabled}
      role={role}
      aria-pressed={role === 'tab' || selected === undefined ? undefined : isOn}
      aria-selected={role === 'tab' ? isOn : undefined}
    >
      {children}
    </button>
  )
}
