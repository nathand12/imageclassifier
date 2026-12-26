import type { BirdView } from '../../types/view'
import { ColorDot } from '../ui/ColorDot'
import { HandwrittenText } from '../ui/HandwrittenText'
import { Pill } from '../ui/Pill'
import { StickerCard } from '../ui/StickerCard'
import { BirdPhoto } from './BirdPhoto'
import styles from './BirdStickerCard.module.css'

type Props = { bird: BirdView }

// The main card: family, photo, names, color key. Always shown.
export function BirdStickerCard({ bird }: Props) {
  return (
    <StickerCard tilt={-1.5} frame="soft">
      <div className={styles.header}>
        <ColorDot color="var(--bird-pop)" size={14} />
        {bird.familyCommon && <span className={styles.family}>{bird.familyCommon}</span>}
      </div>
      {/* key: a new bird gets a fresh photo box, so an earlier load error is forgotten */}
      <BirdPhoto key={bird.id} photos={bird.photos} commonName={bird.commonName} />
      <h2 className={styles.name}>{bird.commonName}</h2>
      {bird.scientificName !== bird.commonName && (
        <HandwrittenText as="p" italic size="lg">
          {bird.scientificName}
        </HandwrittenText>
      )}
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
    </StickerCard>
  )
}
