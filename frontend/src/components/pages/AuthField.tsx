import { useId } from 'react'
import styles from './AuthForm.module.css'

type Props = {
  label: string
  type?: 'text' | 'email' | 'password'
  value: string
  onChange: (value: string) => void
  autoComplete?: string
}

// A labeled input for the sign-in and sign-up cards.
export function AuthField({ label, type = 'text', value, onChange, autoComplete }: Props) {
  const id = useId()
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <input
        id={id}
        className={styles.input}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        required
      />
    </div>
  )
}
