import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { listPhotos } from '../../api/photos'
import type { ListPlace } from '../../hooks/useNeighbors'
import { toPhotoCardView } from '../../lib/toPhotoView'
import type { PhotoSummary } from '../../types/api'
import styles from './RecentPhotosCard.module.css'

const SHOWN = 4
const LAST_UPLOADED: ListPlace['filter'] = { show: 'all', species: null, q: '', sort: 'uploaded' }

type Props = {
  reloadKey?: number // change it to load the list again (Identify: a photo finished uploading)
}

// The last four uploads as small tilted prints. Shows nothing while loading, on a failure,
// or when there are no photos yet. While it loads again the old prints stay, so the card
// does not blink during a folder upload.
export function RecentPhotosCard({ reloadKey = 0 }: Props) {
  const [photos, setPhotos] = useState<PhotoSummary[]>([])

  useEffect(() => {
    const controller = new AbortController()
    listPhotos({ limit: SHOWN }, controller.signal)
      .then((page) => setPhotos(page.items))
      .catch(() => {
        // Cancelled or failed: keep what is shown.
      })
    return () => controller.abort()
  }, [reloadKey])

  if (photos.length === 0) return null

  return (
    <section className={styles.card}>
      <h2 className={styles.label}>RECENT PHOTOS</h2>
      <ul className={styles.prints}>
        {photos
          .slice(0, SHOWN)
          .map((photo) => toPhotoCardView(photo))
          .map((photo, index) => (
            <li key={photo.id}>
              <Link
                to={photo.href}
                state={{ list: { filter: LAST_UPLOADED, at: index + 1 } satisfies ListPlace }}
                className={`${styles.print} ${styles[`tilt${index % 4}`]}`}
                aria-label={`${photo.opens}: ${photo.fileName}`}
              >
                <img src={photo.thumbUrl} alt="" />
              </Link>
            </li>
          ))}
      </ul>
    </section>
  )
}
