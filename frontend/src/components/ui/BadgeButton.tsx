import type { ReactNode } from 'react'
import styles from './BadgeButton.module.css'

type Props = {
  children: ReactNode // the label, in capitals with a full stop: "I SPOTTED IT."
  onClick?: () => void // leave out for a submit button inside a <form>
  type?: 'button' | 'submit'
  color?: 'pop' | 'slate' // bird color or neutral slate
  busy?: boolean // true while a request runs: disabled, aria-busy
  disabled?: boolean
  tilt?: number // degrees; default -2
}

// The tilted "I SPOTTED IT." button.
export function BadgeButton({
  children,
  onClick,
  type = 'button',
  color = 'pop',
  busy = false,
  disabled = false,
  tilt = -2,
}: Props) {
  return (
    <button
      type={type}
      className={`${styles.badge} ${color === 'slate' ? styles.slate : styles.pop}`}
      style={{ transform: `rotate(${tilt}deg)` }}
      onClick={onClick}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    >
      {children}
    </button>
  )
}
