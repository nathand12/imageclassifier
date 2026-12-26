import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { isAbortError } from '../../api/http'
import { listPhotos, photoThumbUrl } from '../../api/photos'
import { formatDate } from '../../lib/format'
import type { PhotoSummary } from '../../types/api'
import { TextLink } from '../ui/TextLink'
import { PaperCard } from './PaperCard'
import styles from './YourPhotosCard.module.css'

type Props = { speciesId: string }

const SHOWN = 6
// Fixed tilts, one per print (each card gets its own fixed amount).
const TILTS = [-2, 1.5, -1, 2, -1.5, 1]

// The user's own photos of this bird. Renders nothing when there are none.
export function YourPhotosCard({ speciesId }: Props) {
  const [loaded, setLoaded] = useState<{ speciesId: string; photos: PhotoSummary[] } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    listPhotos({ species: speciesId, sort: 'newest', limit: 100 }, controller.signal)
      .then((page) => setLoaded({ speciesId, photos: page.items }))
      .catch((error) => {
        // A failed request just hides the card: it is a bonus, not part of the bird.
        if (!isAbortError(error)) setLoaded({ speciesId, photos: [] })
      })
    return () => controller.abort()
  }, [speciesId])

  const photos = loaded && loaded.speciesId === speciesId ? loaded.photos : []
  if (photos.length === 0) return null

  // Sorted by the day they were taken, newest first, so the last one is the oldest.
  const first = photos[photos.length - 1]
  return (
    <PaperCard heading="YOUR PHOTOS" bordered caps>
      <ul className={styles.prints}>
        {photos.slice(0, SHOWN).map((photo, index) => (
          <li key={photo.id}>
            <Link
              to={`/photos/${photo.id}`}
              className={styles.print}
              style={{ transform: `rotate(${TILTS[index % TILTS.length]}deg)` }}
            >
              <img
                src={photoThumbUrl(photo.id)}
                alt={`Your photo ${photo.original_name}`}
                loading="lazy"
              />
            </Link>
          </li>
        ))}
      </ul>
      <p className={styles.first}>
        First photographed {formatDate(first.taken_at ?? first.uploaded_at)}
      </p>
      <TextLink to={`/photos?species=${speciesId}`}>Find them in My photos</TextLink>
    </PaperCard>
  )
}
