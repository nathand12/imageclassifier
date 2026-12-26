import { Link } from 'react-router'
import { useBirdSearch } from '../../hooks/useBirdSearch'
import { getBirdTheme } from '../../lib/colors'
import { ColorDot } from '../ui/ColorDot'
import styles from './SearchResults.module.css'

type Props = { q: string }

const SHOWN = 5

// A short list of quick matches under the search box, each a link to the bird.
export function SearchResults({ q }: Props) {
  const result = useBirdSearch({ q, limit: SHOWN })

  if (result.status === 'loading') return <p className={styles.note}>Searching…</p>
  if (result.status === 'error') return <p className={styles.note}>The search didn't load.</p>
  if (result.items.length === 0) return <p className={styles.note}>No birds match “{q}”.</p>

  return (
    <ul className={styles.list} aria-label="Quick matches">
      {result.items.map((bird) => (
        <li key={bird.id}>
          <Link to={`/birds/${bird.id}`} className={styles.item}>
            <ColorDot color={getBirdTheme(bird.colors, bird.id).pop} size={12} />
            <span>{bird.common_name}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
