import { useState } from 'react'
import { useBirdSearch } from '../../hooks/useBirdSearch'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { getBirdTheme } from '../../lib/colors'
import { ColorDot } from '../ui/ColorDot'
import styles from './BirdPicker.module.css'

type Props = {
  disabled: boolean // true while a review is saving
  onPick: (speciesId: string, name: string) => void
}

const SHOWN = 6

// "Pick another": a labeled search box over all birds. Waits 250 ms after typing stops.
export function BirdPicker({ disabled, onPick }: Props) {
  const [text, setText] = useState('')
  const q = useDebouncedValue(text.trim(), 250)
  const result = useBirdSearch({ q, limit: SHOWN })

  return (
    <div className={styles.box}>
      <label className={styles.field}>
        Search all birds
        <input
          className={styles.input}
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          autoComplete="off"
        />
      </label>
      {result.status === 'loading' && <p className={styles.note}>Searching…</p>}
      {result.status === 'error' && <p className={styles.note}>The search didn't load.</p>}
      {result.status === 'ready' && result.items.length === 0 && (
        <p className={styles.note}>No birds match “{q}”.</p>
      )}
      {result.items.length > 0 && (
        <ul className={styles.list} aria-label="Matching birds">
          {result.items.map((bird) => (
            <li key={bird.id}>
              <button
                type="button"
                className={styles.item}
                disabled={disabled}
                onClick={() => onPick(bird.id, bird.common_name)}
              >
                <ColorDot color={getBirdTheme(bird.colors, bird.id).pop} size={12} />
                &nbsp;{bird.common_name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
