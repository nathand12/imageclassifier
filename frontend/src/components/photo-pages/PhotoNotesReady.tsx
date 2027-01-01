import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { errorMessage } from '../../api/http'
import { useNeighbors, type ListPlace } from '../../hooks/useNeighbors'
import { themeStyle } from '../../lib/colors'
import { largestPicture } from '../../lib/photoSource'
import type { PhotoSummary, ReviewAction } from '../../types/api'
import type { BirdTheme, PhotoView, Sightings } from '../../types/view'
import { HeaderStrip } from '../ui/HeaderStrip'
import { LiveRegion } from '../ui/LiveRegion'
import { MessagePill } from '../ui/MessagePill'
import { PageColumns } from '../ui/PageColumns'
import { TextLink } from '../ui/TextLink'
import type { Steps } from '../ui/ZoomViewer'
import { ConfidenceCard } from './ConfidenceCard'
import { DeleteRow } from './DeleteRow'
import { FieldGuideLinkCard } from './FieldGuideLinkCard'
import { GuessCard } from './GuessCard'
import { OtherGuessesCard } from './OtherGuessesCard'
import { PhotoCard } from './PhotoCard'
import type { NotesState } from './PhotoNotes'
import { PhotoDetailsCard } from './PhotoDetailsCard'
import styles from './PhotoNotesReady.module.css'
import { ReviewRow } from './ReviewRow'

type Props = {
  photo: PhotoView
  list: ListPlace | null // where the photo is in the list it was opened from
  enlarged: boolean
  review: (detectionId: number, action: ReviewAction, speciesId?: string) => Promise<void>
  reclassify: () => Promise<void>
  changePlace: (place: string | null) => Promise<void>
  remove: () => Promise<void>
  sightings: Sightings
  onSightingsChanged: () => void
  onTheme: (theme: BirdTheme | null) => void
}

// The header words: the selected bird's name, or why there is no bird.
function headerTitle(photo: PhotoView, name: string | null): string {
  if (photo.pending) return 'Photo notes · Identifying…'
  if (photo.failed) return "Photo notes · Didn't finish"
  return name ? `Photo notes · ${name}` : 'Photo notes · No bird found'
}

// My photos with the same search and order.
function listAddress({ filter: { show, species, q, sort } }: ListPlace): string {
  const params = new URLSearchParams({ show, species: species ?? '', q, sort })
  for (const [name, value] of [...params]) if (!value) params.delete(name)
  return `/photos?${params}`
}

// A loaded photo. The page's parent gives it a `key` of the photo id, so every new photo
// starts with its own selection and no leftover messages.
export function PhotoNotesReady({
  photo,
  list,
  enlarged,
  review,
  reclassify,
  changePlace,
  remove,
  sightings,
  onSightingsChanged,
  onTheme,
}: Props) {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const [params] = useSearchParams()
  const neighbors = useNeighbors(list)
  // Index of the selected bird. A search on My photos opens the bird it found (?bird=).
  const [selected, setSelected] = useState(() =>
    Math.max(
      0,
      photo.detections.findIndex((d) => String(d.id) === params.get('bird')),
    ),
  )
  const [saving, setSaving] = useState(false) // a review, retry or delete is running
  const [message, setMessage] = useState<string | null>(null) // why something did not save
  const [announce, setAnnounce] = useState('') // text for the screen reader region
  const [placeMessage, setPlaceMessage] = useState<string | null>(null)
  const [deleteMessage, setDeleteMessage] = useState<string | null>(null)

  const bird = photo.detections[selected] ?? photo.detections[0] ?? null
  const theme = bird?.theme ?? null

  // Tell the binder the selected bird's colors (neutral when there is no bird).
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

  async function savePlace(place: string | null) {
    setSaving(true)
    setPlaceMessage(null)
    try {
      await changePlace(place)
      setSelected(0) // the model may have looked again, so the birds can be different ones
      setAnnounce(place ? `Place: ${place}.` : 'Place cleared.')
      onSightingsChanged()
    } catch (error) {
      setPlaceMessage(errorMessage(error, "That didn't save. Try again."))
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
      // Back must not lead to the deleted photo.
      void navigate(list ? listAddress(list) : '/photos', { replace: true })
    } catch (error) {
      setDeleteMessage(errorMessage(error, "That didn't delete. Try again."))
      setSaving(false)
    }
  }

  // Neither of these is a new entry in the history: Back leads to the list.
  const goTo = (to: string, state: NotesState) => void navigate(to, { replace: true, state })
  const stepTo = (next: PhotoSummary | null | undefined, by: number) =>
    next && list
      ? () => goTo(`/photos/${next.id}`, { list: { ...list, at: list.at + by }, enlarged })
      : null
  const steps: Steps | null = list && {
    what: 'photo',
    position: neighbors ? `${list.at} of ${neighbors.total}` : undefined,
    previous: stepTo(neighbors?.previous, -1),
    next: stepTo(neighbors?.next, 1),
    ahead: [neighbors?.next, neighbors?.previous].flatMap((next) =>
      next ? [largestPicture(next.id, next.linked_sha256 ?? null).src] : [],
    ),
  }

  const seen = bird?.speciesId ? (sightings[bird.speciesId]?.count ?? 0) : 0

  return (
    <div className={`bird-theme ${styles.page}`} style={themeStyle(theme)}>
      <HeaderStrip title={headerTitle(photo, bird?.name ?? null)} documentTitle="Photo notes" />
      <PageColumns
        left={
          <>
            <PhotoCard
              photo={photo}
              selected={bird ? photo.detections.indexOf(bird) : -1}
              onSelect={setSelected}
              steps={steps}
              enlarged={enlarged}
              onEnlarge={(next) =>
                goTo(`${pathname}${search}`, { list: list ?? undefined, enlarged: next })
              }
            />
            {bird && (
              <>
                <ReviewRow
                  bird={bird}
                  saving={saving}
                  onConfirm={() => void saveReview('confirm', undefined, `Spotted: ${bird.name}.`)}
                  onPick={(id, name) => void saveReview('correct', id, `Changed to ${name}.`)}
                  onReject={() => void saveReview('reject', undefined, 'Marked as not a bird.')}
                  onBlurry={() => void saveReview('blurry', undefined, 'Marked as too blurry.')}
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
              pending={photo.pending}
              bird={bird}
              retrying={saving}
              onRetry={() => void tryAgain()}
            />
            {photo.groupId !== null && photo.groupSize > 1 && (
              <TextLink to={`/photos/groups?group=${photo.groupId}`}>
                {photo.groupSize} photos together
              </TextLink>
            )}
            {photo.failed && message && <MessagePill>{message}</MessagePill>}
            <PhotoDetailsCard
              photo={photo}
              saving={saving}
              onPlace={(place) => void savePlace(place)}
            />
            {placeMessage && <MessagePill>{placeMessage}</MessagePill>}
            {bird?.speciesId && (
              <FieldGuideLinkCard speciesId={bird.speciesId} name={bird.name} seen={seen} />
            )}
          </>
        }
        footer={
          <DeleteRow
            deleting={saving}
            linked={photo.linkedSha256 !== null}
            message={deleteMessage}
            onDelete={() => void deletePhoto()}
          />
        }
      />
      <LiveRegion message={announce} />
    </div>
  )
}
