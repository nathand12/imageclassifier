import { Link } from 'react-router'
import { ColorDot } from '../ui/ColorDot'
import { HandwrittenText } from '../ui/HandwrittenText'
import styles from './BirdCard.module.css'

export type BirdCardData = {
  id: string
  name: string
  pop: string // the bird's pop shade: the only bird color on the card
  scientificName?: string
  family?: string
  habitat?: string
  seen?: number // shown as "seen 3×"
  firstSeen?: string // already formatted, e.g. "Mar 14, 2026"
}

type Props = { bird: BirdCardData }

// One neutral card for Browse and My sightings. The whole card is one link to the bird page.
export function BirdCard({ bird }: Props) {
  return (
    <Link to={`/birds/${bird.id}`} className={styles.card}>
      <span className={styles.top}>
        <ColorDot color={bird.pop} size={14} />
        <span className={styles.name}>{bird.name}</span>
      </span>
      {bird.scientificName && (
        <HandwrittenText italic size="sm">
          {bird.scientificName}
        </HandwrittenText>
      )}
      {bird.family && <span className={styles.detail}>{bird.family}</span>}
      {bird.habitat && <span className={styles.detail}>{bird.habitat}</span>}
      {bird.firstSeen && <span className={styles.detail}>First seen {bird.firstSeen}</span>}
      {bird.seen !== undefined && bird.seen > 0 && (
        <span className={styles.seen}>seen {bird.seen}×</span>
      )}
    </Link>
  )
}
