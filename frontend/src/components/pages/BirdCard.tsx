import { useState } from 'react'
import { Link } from 'react-router'
import type { CreditedImage } from '../../types/view'
import { ColorDot } from '../ui/ColorDot'
import { EnlargeButton } from '../ui/EnlargeButton'
import { HandwrittenText } from '../ui/HandwrittenText'
import { ImageViewer } from '../ui/ImageViewer'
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

// One neutral card for Browse and My sightings. The link on the name covers the whole card; the
// button on the picture enlarges it.
export function BirdCard({ bird }: Props) {
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  const photo = failed ? null : bird.photo
  return (
    <article className={styles.card} aria-label={bird.name}>
      {photo && (
        <span className={styles.photo}>
          <img
            src={photo.url}
            alt={bird.name}
            loading="lazy"
            decoding="async"
            title={photo.credit ?? undefined}
            onError={() => setFailed(true)}
          />
          {photo.credit && <span className={styles.credit}>{photo.credit}</span>}
          <EnlargeButton corner what={`the photo of ${bird.name}`} onClick={() => setOpen(true)} />
        </span>
      )}
      <span className={styles.top}>
        <ColorDot color={bird.pop} size={14} />
        <Link to={`/birds/${bird.id}`} className={styles.name}>
          {bird.name}
        </Link>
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
      {open && photo && (
        <ImageViewer
          title={bird.name}
          prefix="Photo"
          images={[{ ...photo, url: photo.largeUrl ?? photo.url, alt: bird.name }]}
          onClose={() => setOpen(false)}
        />
      )}
    </article>
  )
}
