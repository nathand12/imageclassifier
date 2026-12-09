import { Link } from 'react-router'
import { formatDate } from '../../lib/format'
import type { PhotoCardView } from '../../types/view'
import { ColorDot } from '../ui/ColorDot'
import { PictureBox } from '../ui/PictureBox'
import styles from './PhotoGridCard.module.css'

type Props = {
  photo: PhotoCardView
}

// One card of the My photos grid. The whole card is a single link to the photo's notes.
export function PhotoGridCard({ photo }: Props) {
  return (
    <Link to={`/photos/${photo.id}`} className={styles.card}>
      <PictureBox>
        <img src={photo.thumbUrl} alt="" loading="lazy" />
      </PictureBox>
      <span className={styles.name}>
        {photo.dot && <ColorDot color={photo.dot} />}
        {photo.birdName ?? photo.fileName}
      </span>
      <span className={styles.meta}>
        <span>{formatDate(photo.uploadedAt)}</span>
        {photo.moreCount > 0 && <span>+{photo.moreCount} more</span>}
      </span>
      <span className={styles.status}>{photo.statusWord}</span>
    </Link>
  )
}
