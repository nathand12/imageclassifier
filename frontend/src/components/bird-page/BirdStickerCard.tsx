import type { BirdView, Sightings } from '../../types/view'
import { ColorDot } from '../ui/ColorDot'
import { HandwrittenText } from '../ui/HandwrittenText'
import { Pill } from '../ui/Pill'
import { BirdPhoto } from './BirdPhoto'
import styles from './BirdStickerCard.module.css'
import { SightingCounter } from './SightingCounter'

type Props = {
  bird: BirdView
  sightings: Sightings
  onAdd: (birdId: string) => void
  onRemove: (birdId: string) => void
  error: string | null // why a sighting was not saved
}

// The main card: names, photos, color key and the sighting counter.
export function BirdStickerCard({ bird, sightings, onAdd, onRemove, error }: Props) {
  return (
    <section className={styles.card}>
      <header>
        <p className={styles.family}>
          <ColorDot color="var(--bird-pop)" size={14} />
          {bird.familyCommon}
        </p>
        <h2 className={styles.name}>{bird.commonName}</h2>
        {bird.scientificName !== bird.commonName && (
          <HandwrittenText as="p" italic>
            {bird.scientificName}
          </HandwrittenText>
        )}
      </header>
      {/* key: a new bird gets a fresh photo box, so an earlier load error is forgotten */}
      <BirdPhoto key={bird.id} photos={bird.photos} commonName={bird.commonName} />
      {bird.colorKey.length > 0 && (
        <ul className={styles.colors} aria-label="Colors">
          {bird.colorKey.map((color) => (
            <li key={color.name}>
              <Pill>
                <ColorDot color={color.swatch} size={12} />
                {color.name}
              </Pill>
            </li>
          ))}
        </ul>
      )}
      <SightingCounter
        birdId={bird.id}
        sightings={sightings}
        onAdd={onAdd}
        onRemove={onRemove}
        error={error}
      />
    </section>
  )
}
