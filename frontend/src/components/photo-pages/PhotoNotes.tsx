// /photos/:id. Takes the colors of the selected bird.
//
// Props (set by App):
//   sightings           the user's sightings, keyed by bird id (the "seen 3×" line)
//   onSightingsChanged  called after a review, so App reloads the sightings
//   onTheme             called with the selected bird's theme (side tab color); null = neutral
import { useState } from 'react'
import { useLocation, useParams } from 'react-router'
import type { ListPlace } from '../../hooks/useNeighbors'
import { usePhoto } from '../../hooks/usePhoto'
import type { BirdTheme, PhotoView, Sightings } from '../../types/view'
import { HeaderStrip } from '../ui/HeaderStrip'
import { LiveRegion } from '../ui/LiveRegion'
import { PageMessage } from '../ui/PageMessage'
import { PlaceholderBlocks } from '../ui/PlaceholderBlocks'
import { PhotoNotesReady } from './PhotoNotesReady'

export type Props = {
  sightings: Sightings // for "seen 3x" on the field guide link card
  onSightingsChanged: () => void // call after every review: the backend changed the sightings, App reloads them
  onTheme: (theme: BirdTheme | null) => void // tell the binder the selected bird's colors; null = neutral
}

// What a link to this page can bring along.
export type NotesState = {
  list?: ListPlace // where the photo is in the list it was opened from
  enlarged?: boolean // the photo is in the whole window
} | null

const notYet = () => Promise.reject(new Error('The photo is still loading.'))
const LOADING = { review: notYet, reclassify: notYet, changePlace: notYet, remove: notYet }

export function PhotoNotes({ sightings, onSightingsChanged, onTheme }: Props) {
  const { id = '' } = useParams()
  const result = usePhoto(id)
  const state = useLocation().state as NotesState

  // On the way to the next photo of a list, the last one stays on screen until it is there.
  const [shown, setShown] = useState<PhotoView | null>(null)
  const loaded = result.status === 'ready' ? result.photo : null
  if (loaded && loaded !== shown) setShown(loaded)
  const photo = loaded ?? (state?.list && result.status === 'loading' ? shown : null)

  if (photo) {
    const actions = result.status === 'ready' ? result : LOADING
    return (
      <PhotoNotesReady
        key={photo.id}
        photo={photo}
        list={state?.list ?? null}
        enlarged={state?.enlarged === true}
        review={actions.review}
        reclassify={actions.reclassify}
        changePlace={actions.changePlace}
        remove={actions.remove}
        sightings={sightings}
        onSightingsChanged={onSightingsChanged}
        onTheme={onTheme}
      />
    )
  }

  return (
    <>
      <HeaderStrip title="Photo notes" />
      {result.status === 'loading' && (
        <>
          <PlaceholderBlocks variant="cards" />
          <LiveRegion message="Loading the photo." />
        </>
      )}
      {result.status === 'notFound' && (
        <PageMessage
          title="We couldn't find that photo."
          link={{ to: '/photos', label: 'Back to My photos' }}
        />
      )}
      {result.status === 'error' && (
        <PageMessage
          title="This page didn't load."
          action={{ label: 'Try again', onClick: result.retry }}
        />
      )}
    </>
  )
}
