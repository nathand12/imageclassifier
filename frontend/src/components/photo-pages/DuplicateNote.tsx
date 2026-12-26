import { photoThumbUrl } from '../../api/photos'
import { PillButton } from '../ui/PillButton'
import { TextLink } from '../ui/TextLink'
import styles from './DuplicateNote.module.css'

type Props = {
  photoId: number // the same photo in My photos
  onKeepBoth: () => void
  onSkip: () => void
}

// The chosen photo is already in My photos: the user decides what happens to the second copy.
export function DuplicateNote({ photoId, onKeepBoth, onSkip }: Props) {
  return (
    <section className={styles.note} role="alert">
      <img className={styles.thumb} src={photoThumbUrl(photoId)} alt="" />
      <p className={styles.text}>You already have this photo.</p>
      <TextLink to={`/photos/${photoId}`}>See it</TextLink>
      <PillButton onClick={onSkip}>Skip it</PillButton>
      <PillButton onClick={onKeepBoth}>Keep both</PillButton>
    </section>
  )
}
