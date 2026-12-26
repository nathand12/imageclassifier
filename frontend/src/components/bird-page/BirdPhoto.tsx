import { useState } from 'react'
import type { CreditedImage } from '../../types/view'
import { EnlargeButton } from '../ui/EnlargeButton'
import { ImageViewer } from '../ui/ImageViewer'
import { CreditLine } from './CreditLine'
import styles from './BirdPhoto.module.css'

type Props = {
  photos: CreditedImage[] // only photos that may be shown; empty means "No photo yet"
  commonName: string
}

const altOf = (photo: CreditedImage, commonName: string) =>
  photo.sex ? `Photo of a ${photo.sex} ${commonName}` : `Photo of ${commonName}`

// The bird's photos: the chosen one large, the others beside or under it, and its credit.
// It takes all the room its card has left; a click opens the photo in the whole window.
export function BirdPhoto({ photos, commonName }: Props) {
  const [selected, setSelected] = useState(0)
  const [failed, setFailed] = useState<string[]>([]) // urls that did not load
  const [open, setOpen] = useState(false)

  const shown = photos.filter((photo) => !failed.includes(photo.url))
  const index = Math.min(selected, shown.length - 1)
  const photo = shown[index]

  if (!photo) {
    return (
      <div className={styles.gallery}>
        <div
          className={`${styles.main} ${styles.placeholder}`}
          role="img"
          aria-label={`No photo available for ${commonName}`}
        >
          No photo yet
        </div>
      </div>
    )
  }
  return (
    <>
      <div className={styles.gallery}>
        <div className={styles.main}>
          <img
            key={photo.url}
            src={photo.largeUrl ?? photo.url}
            alt={altOf(photo, commonName)}
            loading="lazy"
            decoding="async"
            onError={() => setFailed((urls) => [...urls, photo.url])}
          />
          <EnlargeButton what="the photo" onClick={() => setOpen(true)} />
          {photo.sex && (
            <span className={styles.sex} aria-hidden="true">
              {photo.sex === 'male' ? 'Male' : 'Female'}
            </span>
          )}
        </div>
        {shown.length > 1 && (
          <ul className={styles.strip} aria-label={`Photos of ${commonName}`}>
            {shown.map((item, i) => (
              <li key={item.url}>
                <button
                  type="button"
                  className={`${styles.thumb} ${i === index ? styles.current : ''}`}
                  aria-label={`Show photo ${i + 1} of ${shown.length}`}
                  aria-pressed={i === index}
                  onClick={() => setSelected(i)}
                >
                  <img src={item.url} alt="" loading="lazy" decoding="async" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <CreditLine
        prefix="Photo"
        credit={photo.credit}
        source={photo.source}
        sourceUrl={photo.pageUrl}
        license={photo.licenseLabel}
        licenseUrl={photo.licenseUrl}
      />
      {open && (
        <ImageViewer
          title={commonName}
          prefix="Photo"
          start={index}
          images={shown.map((item) => ({
            ...item,
            url: item.largeUrl ?? item.url,
            alt: altOf(item, commonName),
          }))}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}
