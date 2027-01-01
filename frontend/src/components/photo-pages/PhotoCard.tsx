import type { ReviewStatus } from '../../types/api'
import type { PhotoView } from '../../types/view'
import { ColorDot } from '../ui/ColorDot'
import { EnlargeButton } from '../ui/EnlargeButton'
import { HandwrittenText } from '../ui/HandwrittenText'
import { PictureBox } from '../ui/PictureBox'
import { PillButton } from '../ui/PillButton'
import { StickerCard } from '../ui/StickerCard'
import type { Steps } from '../ui/ZoomViewer'
import { BirdBoxes } from './BirdBoxes'
import { PhotoViewer } from './PhotoViewer'
import styles from './PhotoCard.module.css'

// Birds without a name, on their pill.
const SET_ASIDE: Partial<Record<ReviewStatus, string>> = {
  REJECTED: ' (not a bird)',
  TOO_BLURRY: ' (too blurry)',
  UNRELIABLE: ' (discarded)',
}

type Props = {
  photo: PhotoView
  selected: number // index of the selected bird; -1 when the photo has none
  onSelect: (index: number) => void
  steps: Steps | null // to the other photos of the list this one was opened from
  enlarged: boolean
  onEnlarge: (enlarged: boolean) => void
}

// The big card: the whole photo with a box on every bird, the file name,
// and one pill per bird (the same choice as the boxes, for people who find a pill easier).
export function PhotoCard(props: Props) {
  const { photo, selected, onSelect, steps, enlarged, onEnlarge } = props
  return (
    <StickerCard frame="soft">
      <div className={styles.head}>
        <p className={styles.label}>
          <ColorDot color="var(--bird-pop)" />
          your photo {steps?.position}
        </p>
        {steps && (
          <>
            <PillButton onClick={() => steps.previous?.()} disabled={!steps.previous}>
              Previous photo
            </PillButton>
            <PillButton onClick={() => steps.next?.()} disabled={!steps.next}>
              Next photo
            </PillButton>
          </>
        )}
      </div>
      <PictureBox fill className={styles.stage}>
        <img src={photo.fileUrl} alt={`Your photo: ${photo.fileName}`} />
        {/* Covers the photo, below the boxes: a click on a bird selects it, any other enlarges. */}
        <EnlargeButton onClick={() => onEnlarge(true)} />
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
                {`${bird.number} ${bird.name}${SET_ASIDE[bird.reviewStatus] ?? ''}`}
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
          steps={steps}
          onClose={() => onEnlarge(false)}
        />
      )}
    </StickerCard>
  )
}
