import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { errorMessage } from '../../api/http'
import { themeStyle } from '../../lib/colors'
import type { ReviewAction } from '../../types/api'
import type { BirdTheme, PhotoView, Sightings } from '../../types/view'
import { HeaderStrip } from '../ui/HeaderStrip'
import { LiveRegion } from '../ui/LiveRegion'
import { MessagePill } from '../ui/MessagePill'
import { PageColumns } from '../ui/PageColumns'
import { ConfidenceCard } from './ConfidenceCard'
import { DeleteRow } from './DeleteRow'
import { FieldGuideLinkCard } from './FieldGuideLinkCard'
import { GuessCard } from './GuessCard'
import { OtherGuessesCard } from './OtherGuessesCard'
import { PhotoCard } from './PhotoCard'
import { PhotoDetailsCard } from './PhotoDetailsCard'
import { ReviewRow } from './ReviewRow'

type Props = {
  photo: PhotoView
  review: (detectionId: number, action: ReviewAction, speciesId?: string) => Promise<void>
  reclassify: () => Promise<void>
  remove: () => Promise<void>
  sightings: Sightings
  onSightingsChanged: () => void
  onTheme: (theme: BirdTheme | null) => void
}

// The header words: the selected bird's name, or why there is no bird.
function headerTitle(photo: PhotoView, name: string | null): string {
  if (photo.failed) return "Photo notes · Didn't finish"
  return name ? `Photo notes · ${name}` : 'Photo notes · No bird found'
}

// A loaded photo. The page's parent gives it a `key` of the photo id, so every new photo
// starts with the first bird selected and no leftover messages.
export function PhotoNotesReady({
  photo,
  review,
  reclassify,
  remove,
  sightings,
  onSightingsChanged,
  onTheme,
}: Props) {
  const navigate = useNavigate()
  const [selected, setSelected] = useState(0) // index of the selected bird
  const [saving, setSaving] = useState(false) // a review, retry or delete is running
  const [message, setMessage] = useState<string | null>(null) // why something did not save
  const [announce, setAnnounce] = useState('') // text for the screen reader region
  const [deleteMessage, setDeleteMessage] = useState<string | null>(null)

  const bird = photo.detections[selected] ?? photo.detections[0] ?? null
  const theme = bird?.theme ?? null

  // Tell the binder cover the selected bird's colors (neutral when there is no bird).
  useEffect(() => {
    onTheme(theme)
  }, [theme, onTheme])

  // Saves one review, then says what happened. On failure nothing on screen changes.
  async function saveReview(action: ReviewAction, speciesId: string | undefined, done: string) {
    if (!bird || saving) return
    setSaving(true)
    setMessage(null)
    try {
      await review(bird.id, action, speciesId)
      setAnnounce(done)
      onSightingsChanged() // the backend added or removed a sighting
    } catch (error) {
      setMessage(errorMessage(error, "That didn't save. Try again."))
    } finally {
      setSaving(false)
    }
  }

  async function tryAgain() {
    setSaving(true)
    setMessage(null)
    try {
      await reclassify()
    } catch (error) {
      setMessage(errorMessage(error, "That didn't work. Try again."))
    } finally {
      setSaving(false)
    }
  }

  async function deletePhoto() {
    setSaving(true)
    setDeleteMessage(null)
    try {
      await remove()
      onSightingsChanged() // its linked sightings are gone too
      navigate('/photos')
    } catch (error) {
      setDeleteMessage(errorMessage(error, "That didn't delete. Try again."))
      setSaving(false)
    }
  }

  const seen = bird?.speciesId ? (sightings[bird.speciesId]?.count ?? 0) : 0

  return (
    <div className="bird-theme" style={themeStyle(theme)}>
      <HeaderStrip title={headerTitle(photo, bird?.name ?? null)} documentTitle="Photo notes" />
      <PageColumns
        left={
          <>
            <PhotoCard
              photo={photo}
              selected={bird ? photo.detections.indexOf(bird) : -1}
              onSelect={setSelected}
            />
            {bird && (
              <>
                <ReviewRow
                  bird={bird}
                  saving={saving}
                  onConfirm={() => void saveReview('confirm', undefined, `Spotted: ${bird.name}.`)}
                  onPick={(id, name) => void saveReview('correct', id, `Changed to ${name}.`)}
                  onReject={() => void saveReview('reject', undefined, 'Marked as not a bird.')}
                  onUndo={() => void saveReview('undo', undefined, 'Review undone.')}
                />
                {message && <MessagePill>{message}</MessagePill>}
                <OtherGuessesCard
                  guesses={bird.guesses}
                  saving={saving}
                  onChoose={(id, name) => void saveReview('correct', id, `Changed to ${name}.`)}
                />
              </>
            )}
          </>
        }
        right={
          <>
            {bird && <GuessCard bird={bird} />}
            <ConfidenceCard
              failed={photo.failed}
              bird={bird}
              retrying={saving}
              onRetry={() => void tryAgain()}
            />
            {photo.failed && message && <MessagePill>{message}</MessagePill>}
            <PhotoDetailsCard photo={photo} />
            {bird?.speciesId && (
              <FieldGuideLinkCard speciesId={bird.speciesId} name={bird.name} seen={seen} />
            )}
          </>
        }
        footer={
          <DeleteRow
            deleting={saving}
            message={deleteMessage}
            onDelete={() => void deletePhoto()}
          />
        }
      />
      <LiveRegion message={announce} />
    </div>
  )
}
