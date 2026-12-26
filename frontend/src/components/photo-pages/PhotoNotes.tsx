// /photos/:id. Takes the colors of the selected bird.
//
// Props (set by App):
//   sightings           the user's sightings, keyed by bird id (the "seen 3×" line)
//   onSightingsChanged  called after a review, so App reloads the sightings
//   onTheme             called with the selected bird's theme (cover color); null = neutral
import { useParams } from 'react-router'
import { usePhoto } from '../../hooks/usePhoto'
import type { BirdTheme, Sightings } from '../../types/view'
import { HeaderStrip } from '../ui/HeaderStrip'
import { LiveRegion } from '../ui/LiveRegion'
import { PageMessage } from '../ui/PageMessage'
import { PlaceholderBlocks } from '../ui/PlaceholderBlocks'
import { PhotoNotesReady } from './PhotoNotesReady'

export type Props = {
  sightings: Sightings // for "seen 3x" on the field guide link card
  onSightingsChanged: () => void // call after every review: the backend changed the sightings, App reloads them
  onTheme: (theme: BirdTheme | null) => void // tell the binder cover the selected bird's colors; null = neutral
}

export function PhotoNotes({ sightings, onSightingsChanged, onTheme }: Props) {
  const { id = '' } = useParams()
  const result = usePhoto(id)

  if (result.status === 'ready') {
    return (
      <PhotoNotesReady
        key={result.photo.id}
        photo={result.photo}
        review={result.review}
        reclassify={result.reclassify}
        changePlace={result.changePlace}
        remove={result.remove}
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
