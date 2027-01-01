import { useState } from 'react'
import { useNavigate } from 'react-router'
import type { ListPlace } from '../../hooks/useNeighbors'
import { formatDate } from '../../lib/format'
import { largestPicture } from '../../lib/photoSource'
import type { PhotoCardView } from '../../types/view'
import { MessagePill } from '../ui/MessagePill'
import { PillButton } from '../ui/PillButton'
import { ZoomViewer, type Steps } from '../ui/ZoomViewer'
import { BirdOutlines } from './BirdOutlines'

type Props = {
  photo: PhotoCardView
  steps: Steps
  place: ListPlace // of this photo, for its own page
  selected: boolean
  onSelect: () => void
  onDelete: () => Promise<string | null> // answers why it failed
  onClose: () => void
}

// A photo of My photos in the whole window, with a way to the other photos of the list. It can be
// picked for a group or deleted on the way.
export function PhotoSlide(props: Props) {
  const { photo, steps, place, selected, onSelect, onDelete, onClose } = props
  const navigate = useNavigate()
  const [asking, setAsking] = useState<number | null>(null) // the photo the question is about
  const [deleting, setDeleting] = useState(false)
  const [message, setMessage] = useState<{ id: number; text: string } | null>(null)
  const names = photo.tags.map(({ name, count }) => (count > 1 ? `${name} ×${count}` : name))

  async function remove() {
    if (deleting) return
    setDeleting(true)
    const text = await onDelete()
    setDeleting(false)
    setAsking(null)
    setMessage(text ? { id: photo.id, text } : null)
  }

  return (
    <ZoomViewer
      label={`Enlarged photo: ${photo.fileName}`}
      title={`${names.join(', ') || photo.fileName} · ${formatDate(photo.date)}`}
      slide={String(photo.id)}
      {...largestPicture(photo.id, photo.linkedSha256)}
      preview={photo.thumbUrl}
      alt={`Your photo: ${photo.fileName}`}
      size={{ width: photo.width, height: photo.height }}
      overlay={photo.birds.length > 0 ? () => <BirdOutlines {...photo} /> : undefined}
      steps={deleting ? { ...steps, previous: null, next: null } : steps}
      tools={() =>
        asking === photo.id ? (
          <>
            <span>
              {photo.linkedSha256
                ? 'Remove it from the app? The photo in your folder stays.'
                : 'Delete this photo for good?'}
            </span>
            <PillButton onClick={() => void remove()} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Yes, delete it'}
            </PillButton>
            <PillButton onClick={() => setAsking(null)} disabled={deleting}>
              Keep it
            </PillButton>
          </>
        ) : (
          <>
            <PillButton selected={selected} tone="slate" onClick={onSelect}>
              {selected ? 'Selected' : 'Select'}
            </PillButton>
            <PillButton onClick={() => void navigate(photo.href, { state: { list: place } })}>
              {photo.opens}
            </PillButton>
            <PillButton onClick={() => setAsking(photo.id)}>Delete</PillButton>
          </>
        )
      }
      caption={message?.id === photo.id && <MessagePill>{message.text}</MessagePill>}
      onKey={(key) => {
        if (key === 'Delete') setAsking(photo.id)
      }}
      onClose={onClose}
    />
  )
}
