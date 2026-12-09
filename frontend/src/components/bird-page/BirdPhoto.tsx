import { useState } from 'react'
import type { CreditedImage } from '../../types/view'
import { PictureBox } from '../ui/PictureBox'
import { CreditLine } from './CreditLine'
import styles from './BirdPhoto.module.css'

type Props = {
  photo: CreditedImage | null // null when the license is not allowed
  commonName: string
}

// The 4:3 picture on the bird card: the photo with its credit, or the "No photo yet" box.
export function BirdPhoto({ photo, commonName }: Props) {
  const [failed, setFailed] = useState(false)

  if (!photo || failed) {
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
      <PictureBox>
        <img
          src={photo.url}
          alt={`Photo of ${commonName}`}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      </PictureBox>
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
