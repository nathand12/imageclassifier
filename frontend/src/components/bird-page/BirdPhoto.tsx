import { useState } from 'react'
import type { CreditedImage } from '../../types/view'
import { PictureBox } from '../ui/PictureBox'
import { CreditLine } from './CreditLine'
import styles from './BirdPhoto.module.css'

type Props = {
  photos: CreditedImage[] // only photos that may be shown; empty means "No photo yet"
  commonName: string
}

// The 4:3 picture on the bird card: the selected photo with its credit, a strip of small
// thumbnails to switch (only when there are several), or the "No photo yet" box.
export function BirdPhoto({ photos, commonName }: Props) {
  const [selected, setSelected] = useState(0)
  const [failed, setFailed] = useState<string[]>([]) // urls that did not load

  const shown = photos.filter((photo) => !failed.includes(photo.url))
  const index = Math.min(selected, shown.length - 1)
  const photo = shown[index]

  if (!photo) {
    return (
      <PictureBox>
        <div
          className={styles.placeholder}
          role="img"
          aria-label={`No photo available for ${commonName}`}
        >
          No photo yet
        </div>
      </PictureBox>
    )
  }
  return (
    <>
      <PictureBox className={styles.whole}>
        <img
          key={photo.url}
          src={photo.url}
          alt={photo.sex ? `Photo of a ${photo.sex} ${commonName}` : `Photo of ${commonName}`}
          loading="lazy"
          onError={() => setFailed((urls) => [...urls, photo.url])}
        />
        {photo.sex && (
          <span className={styles.sex} aria-hidden="true">
            {photo.sex === 'male' ? 'Male' : 'Female'}
          </span>
        )}
      </PictureBox>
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
                <img src={item.thumbUrl ?? item.url} alt="" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <CreditLine
        prefix="Photo"
        credit={photo.credit}
        source={photo.source}
        sourceUrl={photo.pageUrl}
        license={photo.licenseLabel}
        licenseUrl={photo.licenseUrl}
      />
    </>
  )
}
