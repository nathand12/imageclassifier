import type { PhotoView } from '../../types/view'
import { largestPicture } from '../../lib/photoSource'
import { PillButton } from '../ui/PillButton'
import { ZoomViewer, type Steps, type Zoom } from '../ui/ZoomViewer'
import { BirdBoxes } from './BirdBoxes'

type Props = {
  photo: PhotoView
  selected: number // index of the selected bird; -1 when the photo has none
  onSelect: (index: number) => void
  steps: Steps | null // to other photos
  onClose: () => void
}

const TAG = 24 // the number tag, in screen pixels at any zoom

// The user's photo in the whole window, with its boxes and a way from bird to bird.
export function PhotoViewer({ photo, selected, onSelect, steps, onClose }: Props) {
  const bird = photo.detections[selected] ?? null

  // The previous or next bird, around the end. A zoomed photo moves to it.
  function step(by: number, zoom: Zoom) {
    const count = photo.detections.length
    const next = (selected + by + count) % count
    onSelect(next)
    zoom.center(photo.detections[next].box)
  }

  return (
    <ZoomViewer
      label={`Enlarged photo: ${photo.fileName}`}
      title={bird ? `${bird.number} ${bird.name}` : photo.fileName}
      {...largestPicture(photo.id, photo.linkedSha256)}
      alt={`Your photo: ${photo.fileName}`}
      preview={photo.thumbUrl}
      size={{ width: photo.width, height: photo.height }}
      steps={steps ?? undefined}
      tools={(zoom) =>
        bird && (
          <>
            {photo.detections.length > 1 && (
              <>
                <PillButton onClick={() => step(-1, zoom)}>Previous bird</PillButton>
                <PillButton onClick={() => step(1, zoom)}>Next bird</PillButton>
              </>
            )}
            <PillButton onClick={() => zoom.fill(bird.box)}>Zoom to bird</PillButton>
          </>
        )
      }
      overlay={
        bird
          ? (scale) => (
              <BirdBoxes
                width={photo.width}
                height={photo.height}
                detections={photo.detections}
                selected={selected}
                onSelect={onSelect}
                tagSize={TAG / scale}
              />
            )
          : undefined
      }
      onClose={onClose}
    />
  )
}
