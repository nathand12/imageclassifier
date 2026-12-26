import { Link } from 'react-router'
import { formatDate } from '../../lib/format'
import type { Sightings } from '../../types/view'
import { ColorDot } from '../ui/ColorDot'
import styles from './SearchResults.module.css'

type Props = { sightings: Sightings }

const SHOWN = 5

// The birds the user saw last, each a link.
export function LastSpotted({ sightings }: Props) {
  const last = Object.entries(sightings)
    .sort(([, a], [, b]) => b.lastSeen.localeCompare(a.lastSeen))
    .slice(0, SHOWN)
  if (last.length === 0) return null

  return (
    <section>
      <h2 className={styles.heading}>Last spotted</h2>
      <ul className={styles.list}>
        {last.map(([id, sighting]) => (
          <li key={id}>
            <Link to={`/birds/${id}`} className={styles.item}>
              <ColorDot color={sighting.pop} size={12} />
              <span>{sighting.name}</span>
              <span className={styles.date}>{formatDate(sighting.lastSeen)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
