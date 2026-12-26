import { useState } from 'react'
import { Link } from 'react-router'
import type { CreditedImage } from '../../types/view'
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
  photo?: CreditedImage | null // only photos that may be shown (see toCreditedPhoto)
}

type Props = { bird: BirdCardData }

// One neutral card for Browse and My sightings. The whole card is one link to the bird page.
export function BirdCard({ bird }: Props) {
  const [failed, setFailed] = useState(false)
  const photo = failed ? null : bird.photo
  return (
    <Link to={`/birds/${bird.id}`} className={styles.card}>
      {photo && (
        <span className={styles.photo}>
          <img
            src={photo.thumbUrl ?? photo.url}
            alt={bird.name}
            loading="lazy"
            title={photo.credit ?? undefined}
            onError={() => setFailed(true)}
          />
          {photo.credit && <span className={styles.credit}>{photo.credit}</span>}
        </span>
      )}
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
