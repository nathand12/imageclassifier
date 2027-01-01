import { useState } from 'react'
import { useBird } from '../../hooks/useBird'
import { altOf, labelOf, toViewerImages } from '../../lib/guidePhotos'
import type { CreditedImage, GuessView } from '../../types/view'
import { ImageViewer } from '../ui/ImageViewer'
import styles from './GuidePhotos.module.css'

const MOST = 6 // the guide has no more

type Props = { guess: GuessView; speciesId: string }

// The first photo came with the guess; the others follow.
function usePhotos({ guess, speciesId }: Props): { photos: CreditedImage[]; loading: boolean } {
  const result = useBird(speciesId)
  if (result.status === 'ready') return { photos: result.bird.photos, loading: false }
  return { photos: guess.photo ? [guess.photo] : [], loading: result.status === 'loading' }
}

// Every photo the guide has of the guessed bird, side by side, to compare with the user's. A click
// opens them in the whole window.
export function GuidePhotos(props: Props) {
  const { name } = props.guess
  const { photos, loading } = usePhotos(props)
  const [open, setOpen] = useState<number | null>(null)
  if (!loading && photos.length === 0) return null
  const places = loading ? MOST : photos.length // the room is kept while they load
  const credits = photos.map((photo) => photo.credit ?? photo.source).join(' · ')

  return (
    <div>
      <ul className={styles.photos} data-count={places} aria-label={`Photos of ${name}`}>
        {photos.map((photo, i) => (
          <li key={i}>
            <button
              type="button"
              className={styles.photo}
              aria-label={`Enlarge: ${altOf(photo, name)}, ${i + 1} of ${photos.length}`}
              title={photo.credit ?? undefined}
              onClick={() => setOpen(i)}
            >
              <img src={photo.url} alt="" />
              {labelOf(photo) && <span className={styles.label}>{labelOf(photo)}</span>}
            </button>
          </li>
        ))}
      </ul>
      <p className={styles.credits} title={credits}>
        Photos: {credits}
      </p>
      {open !== null && (
        <GuideViewer photos={photos} name={name} start={open} onClose={() => setOpen(null)} />
      )}
    </div>
  )
}

type ViewerProps = {
  photos: CreditedImage[]
  name: string
  start?: number
  onClose: () => void
}

function GuideViewer({ photos, name, start, onClose }: ViewerProps) {
  return (
    <ImageViewer
      key={photos.length} // the others arrived
      title={name}
      prefix="Photo"
      images={toViewerImages(photos, name)}
      start={start}
      onClose={onClose}
    />
  )
}

// The small photo of another guess. It opens all photos of that bird in the whole window.
export function GuidePhotoButton({ guess }: { guess: GuessView }) {
  const [open, setOpen] = useState(false)
  if (!guess.photo) return <span className={styles.small} />
  return (
    <>
      <button
        type="button"
        className={styles.small}
        aria-label={`Photos of ${guess.name}`}
        title={`Photos of ${guess.name}`}
        onClick={() => setOpen(true)}
      >
        <img key={guess.photo.url} src={guess.photo.url} alt="" />
      </button>
      {open && guess.speciesId && (
        <OpenPhotos guess={guess} speciesId={guess.speciesId} onClose={() => setOpen(false)} />
      )}
    </>
  )
}

function OpenPhotos({ onClose, ...props }: Props & { onClose: () => void }) {
  return <GuideViewer photos={usePhotos(props).photos} name={props.guess.name} onClose={onClose} />
}
