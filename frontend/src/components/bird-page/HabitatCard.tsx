import { useState } from 'react'
import { HABITAT_PHOTOS, hasUsablePhoto } from '../../lib/habitats'
import type { HabitatPhotoId } from '../../lib/habitats'
import { licenseUrl } from '../../lib/photoLicense'
import type { BirdView } from '../../types/view'
import { HandwrittenText } from '../ui/HandwrittenText'
import { PillButton } from '../ui/PillButton'
import { CreditLine } from './CreditLine'
import styles from './HabitatCard.module.css'

type Props = { habitats: BirdView['habitats'] }

// The tilted habitat card. Always shown. Tabs only when there is more than one habitat.
export function HabitatCard({ habitats }: Props) {
  const [selected, setSelected] = useState(0)
  const [failedPhotos, setFailedPhotos] = useState<string[]>([]) // photo ids whose file did not load

  const habitat = habitats[selected] ?? habitats[0]
  const photoId = (habitat?.photoId ?? 'sky') as HabitatPhotoId
  const photo = HABITAT_PHOTOS[photoId]
  const showPhoto = hasUsablePhoto(photo) && !failedPhotos.includes(photoId)
  const label = habitat?.label ?? null

  return (
    <section className={styles.card}>
      <div className={styles.header}>
        <h2 className={styles.title}>HABITAT</h2>
        {habitats.length > 1 ? (
          <div role="tablist" aria-label="Habitats" className={styles.tabs}>
            {habitats.map((item, index) => (
              <PillButton
                key={item.photoId + index}
                role="tab"
                selected={index === selected}
                onClick={() => setSelected(index)}
              >
                {item.name ?? 'habitat'}
              </PillButton>
            ))}
          </div>
        ) : (
          habitat?.name && <HandwrittenText size="lg">{habitat.name}</HandwrittenText>
        )}
      </div>
      {showPhoto ? (
        <>
          <img
            className={styles.photo}
            src={photo.file}
            alt={photo.alt}
            loading="lazy"
            onError={() => setFailedPhotos([...failedPhotos, photoId])}
          />
          <div className={styles.credit}>
            <CreditLine
              prefix="Habitat"
              credit={photo.credit}
              source={photo.source}
              sourceUrl={photo.sourceUrl || null}
              license={photo.license}
              licenseUrl={licenseUrl(photo.license)}
            />
          </div>
        </>
      ) : (
        // The flat stand-in box until a real photo is available.
        <div className={styles.standIn} role="img" aria-label={photo.alt}>
          {label && <HandwrittenText size="lg">{label}</HandwrittenText>}
        </div>
      )}
    </section>
  )
}
