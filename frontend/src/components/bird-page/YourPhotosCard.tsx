import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { isAbortError } from '../../api/http'
import { listPhotos, photoThumbUrl } from '../../api/photos'
import type { ListPlace } from '../../hooks/useNeighbors'
import { formatDate } from '../../lib/format'
import type { PhotoSummary } from '../../types/api'
import { FixedCard } from '../ui/FixedCard'
import { TextLink } from '../ui/TextLink'

import styles from './YourPhotosCard.module.css'

type Props = { speciesId: string }

const SHOWN = 8

// The user's own photos of this bird, newest first.
export function YourPhotosCard({ speciesId }: Props) {
  const [loaded, setLoaded] = useState<{ speciesId: string; photos: PhotoSummary[] } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    listPhotos({ species: speciesId, sort: 'newest', limit: 100 }, controller.signal)
      .then((page) => setLoaded({ speciesId, photos: page.items }))
      .catch((error) => {
        // A failed request just leaves the card empty: it is a bonus, not part of the bird.
        if (!isAbortError(error)) setLoaded({ speciesId, photos: [] })
      })
    return () => controller.abort()
  }, [speciesId])

  const filter: ListPlace['filter'] = { show: 'all', species: speciesId, q: '', sort: 'newest' }
  const photos = loaded && loaded.speciesId === speciesId ? loaded.photos : []

  // Sorted by the day they were taken, newest first, so the last one is the oldest.
  const first = photos.at(-1)
  return (
    <FixedCard label="YOUR PHOTOS" area="yours" empty={first ? '' : 'None of this bird yet.'}>
      <ul className={styles.prints}>
        {photos.slice(0, SHOWN).map((photo, index) => (
          <li key={photo.id}>
            <Link
              to={`/photos/${photo.id}`}
              state={{ list: { filter, at: index + 1 } satisfies ListPlace }}
              className={styles.print}
            >
              <img
                src={photoThumbUrl(photo.id)}
                alt={`Your photo ${photo.original_name}`}
                loading="lazy"
                decoding="async"
              />
            </Link>
          </li>
        ))}
      </ul>
      {first && (
        <p className={styles.first}>
          First photographed {formatDate(first.taken_at ?? first.uploaded_at)}
        </p>
      )}
      <TextLink to={`/photos?species=${speciesId}`}>Find them in My photos</TextLink>
    </FixedCard>
  )
}
