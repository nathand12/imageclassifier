import { useSearchParams } from 'react-router'
import { HABITAT_ROWS } from '../../lib/habitats'
import styles from './SearchBox.module.css'

// The "Habitat" select: sets ?habitat= on Browse and keeps the search text.
// The dashboard shows it only on Browse.
export function HabitatFilter() {
  const [params, setParams] = useSearchParams()
  const current = params.get('habitat') ?? ''

  function change(value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set('habitat', value)
    else next.delete('habitat')
    setParams(next)
  }

  return (
    <label className={styles.field}>
      <span className={styles.label}>Habitat</span>
      <select className={styles.input} value={current} onChange={(e) => change(e.target.value)}>
        <option value="">All habitats</option>
        {HABITAT_ROWS.map((row) => (
          <option key={row.value} value={row.value}>
            {row.label}
          </option>
        ))}
      </select>
    </label>
  )
}
