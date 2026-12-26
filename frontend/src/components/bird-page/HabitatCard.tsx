import { useState } from 'react'
import { HABITAT_PHOTOS, hasUsablePhoto } from '../../lib/habitats'
import type { HabitatPhotoId } from '../../lib/habitats'
import { licenseUrl } from '../../lib/photoLicense'
import type { BirdView } from '../../types/view'
import { HandwrittenText } from '../ui/HandwrittenText'
import { PillButton } from '../ui/PillButton'
import styles from './HabitatCard.module.css'
import { PictureCard } from './PictureCard'

type Props = { habitats: BirdView['habitats'] }

// A photo of the bird's habitat. Tabs only when there is more than one habitat.
export function HabitatCard({ habitats }: Props) {
  const [selected, setSelected] = useState(0)
  const habitat = habitats[selected] ?? habitats[0]
  const photo = HABITAT_PHOTOS[(habitat?.photoId ?? 'sky') as HabitatPhotoId]

  return (
    <PictureCard
      label="HABITAT"
      area="habitat"
      title={habitat?.name ?? 'Habitat'}
      what="the habitat"
      prefix="Habitat"
      empty={habitat?.label ?? 'No photo yet'}
      image={
        hasUsablePhoto(photo)
          ? {
              url: photo.file,
              alt: photo.alt,
              credit: photo.credit,
              source: photo.source,
              pageUrl: photo.sourceUrl || null,
              licenseLabel: photo.license,
              licenseUrl: licenseUrl(photo.license),
            }
          : null
      }
      aside={
        habitats.length > 1 ? (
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
        )
      }
    />
  )
}
