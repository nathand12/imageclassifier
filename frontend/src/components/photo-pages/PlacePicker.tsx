import { useState } from 'react'
import { usePlaceSearch } from '../../hooks/usePlaceSearch'
import { TextButton } from '../ui/TextButton'
import picker from './BirdPicker.module.css'
import styles from './PlacePicker.module.css'

type Props = {
  label: string
  place: string | null
  disabled?: boolean
  onChange: (place: string | null) => void
}

// Where a photo was taken: the chosen town with "Change" and "Clear", or a search box with
// the towns that match. Only a town from the list counts, because the app must know where it is.
export function PlacePicker({ label, place, disabled = false, onChange }: Props) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const search = usePlaceSearch(text)

  function choose(next: string | null) {
    setEditing(false)
    setText('')
    onChange(next)
  }

  if (place && !editing) {
    return (
      <div className={styles.chosen}>
        <span className={styles.label}>{label}</span>
        <span className={styles.place}>{place}</span>
        <TextButton onClick={() => setEditing(true)} disabled={disabled}>
          Change place
        </TextButton>
        <TextButton onClick={() => choose(null)} disabled={disabled}>
          Clear place
        </TextButton>
      </div>
    )
  }

  return (
    <div className={styles.search}>
      <label className={picker.field}>
        {label}
        <input
          className={picker.input}
          type="search"
          value={text}
          placeholder="Town, state or province"
          disabled={disabled}
          onChange={(event) => setText(event.target.value)}
          autoComplete="off"
        />
      </label>
      {search.status === 'error' && <p className={picker.note}>The places didn't load.</p>}
      {search.status === 'ready' && search.names.length === 0 && (
        <p className={picker.note}>We don't know that town. Try a bigger one nearby.</p>
      )}
      {search.names.length > 0 && (
        <ul className={picker.list} aria-label="Matching places">
          {search.names.map((name) => (
            <li key={name}>
              <button
                type="button"
                className={picker.item}
                disabled={disabled}
                onClick={() => choose(name)}
              >
                {name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && <TextButton onClick={() => setEditing(false)}>Keep {place}</TextButton>}
    </div>
  )
}
