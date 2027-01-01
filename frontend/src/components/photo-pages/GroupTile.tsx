import { Link } from 'react-router'
import { birdCropUrl, photoThumbUrl } from '../../api/photos'
import type { PhotoSummary } from '../../types/api'
import { EnlargeButton } from '../ui/EnlargeButton'
import { PictureBox } from '../ui/PictureBox'
import styles from './GroupRow.module.css'

type Props = {
  photo: PhotoSummary
  picked: boolean
  disabled: boolean
  label: string // what a click does, before the name of the photo: "Select"
  onPick: () => void
  onEnlarge?: () => void
}

// "14:03:27", as the camera's clock said.
const timeOf = (photo: PhotoSummary) => photo.taken_at?.slice(11, 19) ?? photo.original_name

// One photo of a group. It shows the bird itself, large enough to compare; a photo with several
// birds is shown whole. A click picks it.
export function GroupTile({ photo, picked, disabled, label, onPick, onEnlarge }: Props) {
  const { birds } = photo
  const none = photo.too_blurry ? 'Too blurry' : 'No bird'
  const names = [...new Set(birds.map((bird) => bird.name))].join(', ') || none
  const borrowed = birds.some((bird) => bird.from_group)
  const open = birds.some(
    (bird) => bird.needs_review && bird.review_status === 'UNREVIEWED' && !bird.from_group,
  )
  const src = birds.length === 1 ? birdCropUrl(birds[0].detection_id) : photoThumbUrl(photo.id)
  return (
    <li className={`${styles.tile} ${picked ? styles.picked : ''}`}>
      <label className={styles.pick}>
        <input
          type="checkbox"
          checked={picked}
          disabled={disabled}
          onChange={onPick}
          aria-label={`${label} ${names}, ${photo.original_name}`}
        />
      </label>
      <PictureBox>
        <img src={src} alt="" loading="lazy" decoding="async" />
        {onEnlarge && <EnlargeButton corner what={photo.original_name} onClick={onEnlarge} />}
      </PictureBox>
      <Link to={`/photos/${photo.id}`} className={styles.name} title="Photo notes">
        {names}
      </Link>
      <span className={styles.meta}>
        {timeOf(photo)}
        {borrowed && ' · name from the group'}
        {open && ' · not sure'}
      </span>
    </li>
  )
}
