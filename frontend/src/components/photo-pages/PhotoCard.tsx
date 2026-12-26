import { useState } from 'react'
import type { PhotoView } from '../../types/view'
import { ColorDot } from '../ui/ColorDot'
import { HandwrittenText } from '../ui/HandwrittenText'
import { PictureBox } from '../ui/PictureBox'
import { PillButton } from '../ui/PillButton'
import { StickerCard } from '../ui/StickerCard'
import { BirdBoxes } from './BirdBoxes'
import { PhotoViewer } from './PhotoViewer'
import styles from './PhotoCard.module.css'

type Props = {
  photo: PhotoView
  selected: number // index of the selected bird; -1 when the photo has none
  onSelect: (index: number) => void
}

// The big tilted card: the whole photo with a box on every bird, the file name,
// and one pill per bird (the same choice as the boxes, for people who find a pill easier).
export function PhotoCard({ photo, selected, onSelect }: Props) {
  const [enlarged, setEnlarged] = useState(false)
  return (
    <StickerCard tilt={-1.5} frame="soft">
      <p className={styles.label}>
        <ColorDot color="var(--bird-pop)" />
        your photo
      </p>
      <PictureBox className={styles.stage}>
        <img src={photo.fileUrl} alt={`Your photo: ${photo.fileName}`} />
        {/* Covers the photo, below the boxes: a click on a bird selects it, any other enlarges. */}
        <button type="button" className={styles.enlarge} onClick={() => setEnlarged(true)}>
          <span className={styles.enlargeLabel}>Enlarge</span>
        </button>
        {photo.detections.length > 0 && (
          <BirdBoxes
            width={photo.width}
            height={photo.height}
            detections={photo.detections}
            selected={selected}
            onSelect={onSelect}
          />
        )}
      </PictureBox>
      <HandwrittenText>{photo.fileName}</HandwrittenText>
      {photo.detections.length > 0 && (
        <ul className={styles.pills} tabIndex={0} aria-label="Birds in this photo">
          {photo.detections.map((bird, index) => (
            <li key={bird.id}>
              <PillButton selected={index === selected} onClick={() => onSelect(index)}>
                {`${bird.number} ${bird.name}${bird.reviewStatus === 'REJECTED' ? ' (not a bird)' : ''}`}
              </PillButton>
            </li>
          ))}
        </ul>
      )}
      {enlarged && (
        <PhotoViewer
          photo={photo}
          selected={selected}
          onSelect={onSelect}
          onClose={() => setEnlarged(false)}
        />
      )}
    </StickerCard>
  )
}
