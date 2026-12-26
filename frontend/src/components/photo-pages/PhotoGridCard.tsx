import { Link } from 'react-router'
import { formatDate } from '../../lib/format'
import type { PhotoCardView } from '../../types/view'
import { ColorDot } from '../ui/ColorDot'
import { PictureBox } from '../ui/PictureBox'
import styles from './PhotoGridCard.module.css'

type Props = {
  photo: PhotoCardView
}

const TAGS_SHOWN = 3

// One card of the My photos grid. The whole card is a single link to the photo's notes.
// After a search for a bird, the photo is shown whole with a box around each match.
export function PhotoGridCard({ photo }: Props) {
  const searched = photo.boxes.length > 0
  const hidden = photo.tags.length - TAGS_SHOWN
  return (
    <Link to={photo.href} className={styles.card}>
      <PictureBox className={searched ? styles.whole : ''}>
        <img src={photo.thumbUrl} alt="" loading="lazy" />
        {searched && (
          // The same trick as on the photo's own page: the view box is the photo's size.
          <svg
            className={styles.overlay}
            viewBox={`0 0 ${photo.width} ${photo.height}`}
            aria-hidden="true"
          >
            {photo.boxes.map(({ detectionId, box }) => {
              const place = {
                x: box.x1,
                y: box.y1,
                width: box.x2 - box.x1,
                height: box.y2 - box.y1,
              }
              return (
                <g key={detectionId}>
                  <rect className={styles.halo} {...place} />
                  <rect className={styles.found} {...place} />
                </g>
              )
            })}
          </svg>
        )}
      </PictureBox>
      {photo.tags.length === 0 && <span className={styles.name}>{photo.fileName}</span>}
      {photo.tags.slice(0, TAGS_SHOWN).map((tag) => (
        <span key={tag.name} className={styles.name}>
          <ColorDot color={tag.pop} />
          {tag.count > 1 ? `${tag.name} ×${tag.count}` : tag.name}
        </span>
      ))}
      {hidden > 0 && <span className={styles.meta}>+{hidden} more</span>}
      <span className={styles.meta}>
        <span>{formatDate(photo.date)}</span>
        {photo.place && <span>{photo.place}</span>}
      </span>
      <span className={styles.status}>{photo.statusWord}</span>
    </Link>
  )
}
