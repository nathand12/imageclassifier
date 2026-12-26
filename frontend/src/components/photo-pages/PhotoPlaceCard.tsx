import { PlacePicker } from './PlacePicker'
import styles from './PhotoPlaceCard.module.css'

type Props = {
  place: string | null
  disabled: boolean // an upload is running
  onChange: (place: string | null) => void
}

// Identify asks where the new photos were taken. It is optional and used for every photo
// that does not carry its own position.
export function PhotoPlaceCard({ place, disabled, onChange }: Props) {
  return (
    <section className={styles.card} aria-label="Place">
      <PlacePicker
        label="Where was it taken?"
        place={place}
        disabled={disabled}
        onChange={onChange}
      />
      <p className={styles.note}>
        Birds that do not live there are ruled out, so fewer names are wrong. A photo that knows its
        own position uses that instead.
      </p>
    </section>
  )
}
