// /review. The birds the model was unsure about, one after the other. Round one: is it this bird,
// yes or no? Round two: the right name for every "no". Swipe, click or use the keys.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { birdCropUrl, photoThumbUrl } from '../../api/photos'
import { useReview, type Answer } from '../../hooks/useReview'
import { themeStyle } from '../../lib/colors'
import { largestPicture } from '../../lib/photoSource'
import { toDetectionView } from '../../lib/toPhotoView'
import type { ReviewItem } from '../../types/api'
import { HeaderStrip } from '../ui/HeaderStrip'
import { LiveRegion } from '../ui/LiveRegion'
import { MessagePill } from '../ui/MessagePill'
import { PageMessage } from '../ui/PageMessage'
import { PlaceholderBlocks } from '../ui/PlaceholderBlocks'
import { ZoomViewer } from '../ui/ZoomViewer'
import { AnswerPanel } from './AnswerPanel'
import styles from './Review.module.css'
import { ReviewProgress } from './ReviewProgress'
import { SwipeCard } from './SwipeCard'

export type Props = {
  onSightingsChanged: () => void // answers were saved: App reloads the sightings
}

export function Review({ onSightingsChanged }: Props) {
  const review = useReview(onSightingsChanged)
  const { current, next, round, answer, undo } = review
  const [enlarged, setEnlarged] = useState<ReviewItem | null>(null)
  const bird = useMemo(() => (current ? toDetectionView(current.detection, 0) : null), [current])
  const fixing = round === 'fix'

  // The next pictures are ready before they are needed.
  useEffect(() => {
    for (const item of next) {
      new Image().src = birdCropUrl(item.detection.id)
      for (const { photo } of toDetectionView(item.detection, 0).guesses) {
        if (photo) new Image().src = photo.url
      }
    }
  }, [next])

  // The number of a guess: 1 is the model's first one, which means "yes".
  const choose = useCallback(
    (index: number) => {
      const guess = bird?.guesses[index]
      if (!guess?.speciesId) return
      if (index === 0) answer({ kind: 'yes' })
      else answer({ kind: 'pick', speciesId: guess.speciesId, name: guess.name })
    },
    [bird, answer],
  )

  const blocked = enlarged !== null
  useEffect(() => {
    const keys: Record<string, Answer> = { n: { kind: 'reject' }, s: { kind: 'skip' } }
    function onKey(event: KeyboardEvent) {
      const typing = event.target instanceof HTMLElement && event.target.closest('input, select')
      // A key that is held down must not answer for a whole row of birds.
      if (event.repeat || typing || blocked || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'z') undo()
      else if (event.ctrlKey || event.metaKey) return
      else if (key === 'arrowright') choose(0)
      else if (key === 'arrowleft' && !fixing) answer({ kind: 'no' })
      else if (/^[1-5]$/.test(key)) choose(Number(key) - 1)
      else if (keys[key]) answer(keys[key])
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [answer, undo, choose, fixing, blocked])

  return (
    <div className={`bird-theme ${styles.page}`} style={themeStyle(bird?.theme ?? null)}>
      <HeaderStrip
        title={current ? `Review · ${review.left} ${fixing ? 'to name' : 'left'}` : 'Review'}
        documentTitle="Review"
      />
      {review.status === 'loading' && <PlaceholderBlocks variant="cards" />}
      {review.status === 'error' && (
        <PageMessage
          title="This page didn't load."
          action={{ label: 'Try again', onClick: review.retry }}
        />
      )}
      {review.status === 'ready' && (current || review.canUndo) && (
        <ReviewProgress
          round={round}
          left={review.left}
          doubts={review.doubts}
          done={review.done}
          canUndo={review.canUndo}
          onUndo={undo}
          onFix={review.setFixing}
        />
      )}
      {review.message && <MessagePill>{review.message}</MessagePill>}
      {review.status === 'ready' && !current && (
        <PageMessage
          title={review.done > 0 ? 'All done. Every bird is reviewed.' : 'Nothing to review.'}
          link={{ to: '/photos', label: 'My photos' }}
        />
      )}
      {current && bird && review.status === 'ready' && (
        <div className={styles.columns}>
          <SwipeCard
            item={current}
            name={bird.name}
            canSwipe={!fixing}
            canAccept={bird.guesses[0]?.speciesId != null}
            onYes={() => choose(0)}
            onNo={() => answer({ kind: 'no' })}
            onEnlarge={() => setEnlarged(current)}
          />
          <AnswerPanel
            key={fixing ? bird.id : 'first'} // round two: an empty search for every bird
            bird={bird}
            fixing={fixing}
            onChoose={choose}
            onAnswer={answer}
          />
        </div>
      )}
      {enlarged && (
        <ZoomViewer
          label={`Enlarged photo: ${enlarged.original_name}`}
          title={enlarged.original_name}
          {...largestPicture(enlarged.detection.photo_id, enlarged.linked_sha256 ?? null)}
          preview={photoThumbUrl(enlarged.detection.photo_id)}
          alt={`Your photo: ${enlarged.original_name}`}
          size={{ width: enlarged.width, height: enlarged.height }}
          start={enlarged.detection.box}
          onClose={() => setEnlarged(null)}
        />
      )}
      <LiveRegion message={bird ? `Is this a ${bird.name}? ${bird.percent} percent.` : ''} />
    </div>
  )
}
