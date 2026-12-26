import { useId } from 'react'
import styles from './AuthForm.module.css'

type Props = {
  label: string
  type?: 'text' | 'email' | 'password'
  value: string
  onChange: (value: string) => void
  autoComplete?: string
  hint?: string // the rule, shown before anything goes wrong: "12 to 72 characters"
  error?: string // what is wrong with this field; takes the place of the hint
}

// A labeled input for the sign-in and sign-up cards.
export function AuthField({
  label,
  type = 'text',
  value,
  onChange,
  autoComplete,
  hint,
  error,
}: Props) {
  const id = useId()
  const noteId = `${id}-note`
  const note = error ?? hint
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
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? noteId : undefined}
        required
      />
      {note && (
        <p id={noteId} className={error ? styles.fieldError : styles.hint}>
          {note}
        </p>
      )}
    </div>
  )
}
