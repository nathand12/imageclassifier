import { useEffect, useState } from 'react'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import type { Period } from '../../lib/uploadTime'
import type { PhotoSort, PhotoSpecies, UploadBatch } from '../../types/api'
import { UploadedFilter } from './UploadedFilter'
import styles from './PhotoSearchBar.module.css'

type Props = {
  q: string
  species: string | null
  sort: PhotoSort
  allSpecies: PhotoSpecies[] // the species on the user's photos
  uploaded: Period | null // only photos uploaded then
  uploads: UploadBatch[]
  onUploaded: (period: string | null) => void
  onSearch: (q: string) => void
  onSpecies: (species: string | null) => void
  onSort: (sort: PhotoSort) => void
}

const SORTS: { value: PhotoSort; label: string }[] = [
  { value: 'uploaded', label: 'Last uploaded' },
  { value: 'newest', label: 'Date taken, newest' },
  { value: 'oldest', label: 'Date taken, oldest' },
  { value: 'place', label: 'Place, A to Z' },
]

// The ways to find a photo: words, one species, the time of the upload, and the order of the cards.
export function PhotoSearchBar(props: Props) {
  const { q, species, sort, allSpecies, uploaded, uploads } = props
  const { onSearch, onSpecies, onSort, onUploaded } = props
  const [text, setText] = useState(q)
  const pause = useDebouncedValue(text, 250)

  // Follow the address when it changes by other means (back button, "Show all"). Done while
  // rendering, which React allows for this "reset on change" case.
  const [seenQ, setSeenQ] = useState(q)
  if (seenQ !== q) {
    setSeenQ(q)
    setText(q)
  }

  useEffect(() => {
    if (pause.trim() !== q) onSearch(pause.trim())
    // Only the typed text should trigger this, not the address changing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pause])

  return (
    <search className={styles.bar}>
      <label className={`${styles.field} ${styles.wide}`}>
        Search my photos
        <input
          className={styles.input}
          type="search"
          value={text}
          placeholder="Bird, place or file name"
          onChange={(event) => setText(event.target.value)}
          autoComplete="off"
        />
      </label>
      <label className={styles.field}>
        Bird
        <select
          className={styles.input}
          value={species ?? ''}
          onChange={(event) => onSpecies(event.target.value || null)}
        >
          <option value="">All birds</option>
          {/* A link from a bird's page can name a species before the list is here. */}
          {species && !allSpecies.some((item) => item.species_id === species) && (
            <option value={species}>This bird</option>
          )}
          {allSpecies.map((item) => (
            <option key={item.species_id} value={item.species_id}>
              {`${item.name} (${item.photo_count})`}
            </option>
          ))}
        </select>
      </label>
      <UploadedFilter period={uploaded} uploads={uploads} onChange={onUploaded} />
      <label className={styles.field}>
        Sort by
        <select
          className={styles.input}
          value={sort}
          onChange={(event) => onSort(event.target.value as PhotoSort)}
        >
          {SORTS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
    </search>
  )
}
