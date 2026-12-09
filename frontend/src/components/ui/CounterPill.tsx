import styles from './CounterPill.module.css'

type Props = {
  text: string // between the buttons: "seen 3×" or "not yet"
  onMinus: () => void
  onPlus: () => void
  minusDisabled?: boolean
  plusDisabled?: boolean
  minusLabel?: string // accessible names
  plusLabel?: string
}

// The "− seen 3× +" pill. The caller works out the text and when − is disabled.
export function CounterPill({
  text,
  onMinus,
  onPlus,
  minusDisabled = false,
  plusDisabled = false,
  minusLabel = 'Remove one sighting',
  plusLabel = 'Add one sighting',
}: Props) {
  return (
    <div className={styles.pill}>
      <button
        type="button"
        className={styles.minus}
        onClick={onMinus}
        disabled={minusDisabled}
        aria-label={minusLabel}
      >
        <span aria-hidden="true">−</span>
      </button>
      <span className={styles.text} aria-live="polite">
        {text}
      </span>
      <button
        type="button"
        className={styles.plus}
        onClick={onPlus}
        disabled={plusDisabled}
        aria-label={plusLabel}
      >
        <span aria-hidden="true">+</span>
      </button>
    </div>
  )
}
