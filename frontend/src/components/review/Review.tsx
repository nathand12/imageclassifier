// /review. A row of tabs: the birds nobody has looked at, and one for each answer. Every tab works the
// same: one bird after the other, is it this one? Swipe, click or use the keys. What a bird already is,
// its tab does not offer again. "Not a bird" and "Too blurry" go to Discarded.
//   ?list=not_sure    the tab (see lists.ts); without it the birds to review
//   ?photo=12         start with this photo (a click on a picture that needs a review)
//   ?day=2026-12-31   only the birds on photos that were identified on that day
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { birdCropUrl, photoThumbUrl } from '../../api/photos'
import { preloadBird } from '../../hooks/useBird'
import { useReview, type Answer, type ReviewHistory } from '../../hooks/useReview'
import { useReviewDays } from '../../hooks/useReviewDays'
import { useSlides } from '../../hooks/useSlides'
import { themeStyle } from '../../lib/colors'
import { dayOf, formatDay } from '../../lib/format'
import { largestPicture } from '../../lib/photoSource'
import { toDetectionView } from '../../lib/toPhotoView'
import type { ReviewCounts, ReviewItem, ReviewList } from '../../types/api'
import { BirdOutlines } from '../photo-pages/BirdOutlines'
import { HeaderStrip } from '../ui/HeaderStrip'
import { Key } from '../ui/Key'
import { LiveRegion } from '../ui/LiveRegion'
import { MessagePill } from '../ui/MessagePill'
import { PageMessage } from '../ui/PageMessage'
import { PlaceholderBlocks } from '../ui/PlaceholderBlocks'
import { ZoomViewer } from '../ui/ZoomViewer'
import { AnswerPanel } from './AnswerPanel'
import { answersFor, guessesOf } from './answers'
import { DayFilter } from './DayFilter'
import { LIST_NAMES, listOf } from './lists'
import { QueueStrip } from './QueueStrip'
import styles from './Review.module.css'
import { ReviewTabs } from './ReviewTabs'
import { SwipeCard, type Flight } from './SwipeCard'

export type Props = {
  counts: ReviewCounts | null // null until they are known
  history: ReviewHistory // the answers of this session
  onSightingsChanged: () => void // answers were saved: App reloads the sightings
}

const FLIGHT_MS = 360 // a little longer than the CSS transition
const STAMPS = {
  yes: 'YES',
  no: 'NO',
  unsure: 'NOT SURE',
  blurry: 'TOO BLURRY',
  reject: 'NOT A BIRD',
  discard: 'DISCARDED',
}
const KEYS: Record<string, Answer['kind']> = {
  arrowright: 'yes',
  arrowleft: 'no',
  arrowdown: 'unsure',
  s: 'unsure',
  b: 'blurry',
  n: 'reject',
  d: 'discard',
}

// "today", "yesterday", "Dec 26, 2026"
const inText = (day: string) =>
  formatDay(day).replace(/^(Today|Yesterday)$/, (d) => d.toLowerCase())
const identifiedOn = (item: ReviewItem) => inText(dayOf(new Date(item.uploaded_at)))

export function Review(props: Props) {
  const [params, setParams] = useSearchParams()
  const list = listOf(params.get('list'))
  const day = list === 'to_review' ? params.get('day') : null
  const onDay = useCallback(
    (next: string | null) => setParams(next ? { day: next } : {}, { replace: true }),
    [setParams],
  )
  return (
    <ReviewTab
      key={`${list} ${day}`}
      {...props}
      list={list}
      day={day}
      photoId={Number(params.get('photo')) || null}
      onDay={onDay}
    />
  )
}

type TabProps = Props & {
  list: ReviewList
  day: string | null
  photoId: number | null
  onDay: (day: string | null) => void
}

function ReviewTab({ onSightingsChanged, counts, history, list, day, photoId, onDay }: TabProps) {
  const [saved, setSaved] = useState(0) // counts the times answers were saved
  const onSaved = useCallback(() => {
    setSaved((n) => n + 1)
    onSightingsChanged()
  }, [onSightingsChanged])
  const review = useReview({ list, photoId, day, history }, onSaved)
  const days = useReviewDays(saved)
  const { current, queue, index } = review
  const [flights, setFlights] = useState<Flight[]>([])
  const [returned, setReturned] = useState(false)
  const [searchingFor, setSearchingFor] = useState<number | null>(null) // the bird
  const slides = useSlides({ items: queue })
  const enlarged = slides.current
  const bird = useMemo(() => (current ? toDetectionView(current.detection, 0) : null), [current])
  const guesses = useMemo(() => (bird ? guessesOf(bird) : []), [bird])
  const offered = answersFor(list)
  const canAccept = offered.includes('yes') && guesses[0]?.speciesId != null
  const searching = bird !== null && searchingFor === bird.id

  // The next pictures are ready before they are needed.
  useEffect(() => {
    for (const item of queue.slice(index + 1, index + 7)) {
      new Image().src = birdCropUrl(item.detection.id)
      for (const { photo } of guessesOf(toDetectionView(item.detection, 0))) {
        if (photo) new Image().src = photo.url
      }
    }
    for (const { detection } of queue.slice(Math.max(0, index), index + 4)) {
      const id = toDetectionView(detection, 0).speciesId
      if (id) {
        void preloadBird(id).then((bird) => {
          for (const photo of bird?.photos ?? []) new Image().src = photo.url
        })
      }
    }
  }, [queue, index])

  // Saves the answer; the picture flies away while the next one is already on top.
  const { answer: save, undo: takeBack, goTo } = review
  const answer = useCallback(
    (given: Answer) => {
      if (!current) return
      const stamp = given.kind === 'pick' ? given.name : STAMPS[given.kind]
      const flight = { item: current, kind: given.kind, stamp }
      setFlights((all) => [...all.filter((f) => f.item !== current), flight])
      setTimeout(() => setFlights((all) => all.filter((f) => f !== flight)), FLIGHT_MS)
      setReturned(false)
      save(given)
    },
    [current, save],
  )
  const undo = useCallback(() => {
    setFlights([])
    setReturned(true)
    takeBack()
  }, [takeBack])
  const show = useCallback(
    (id: number) => {
      setFlights([])
      setReturned(true)
      goTo(id)
    },
    [goTo],
  )

  // The number of a guess: 1 is the name that is asked about, which means "yes".
  const choose = useCallback(
    (at: number) => {
      const guess = guesses[at]
      if (!guess?.speciesId) return
      if (at > 0) answer({ kind: 'pick', speciesId: guess.speciesId, name: guess.name })
      else if (canAccept) answer({ kind: 'yes' })
    },
    [guesses, canAccept, answer],
  )

  // The review has started at the photo from the address. Without it there, Back to this page goes on
  // with the birds that are left.
  const started = review.status === 'ready' && photoId !== null && !review.missing
  useEffect(() => {
    if (started) onDay(day)
  }, [started, onDay, day])

  const waiting = current !== null
  const canUndo = review.done > 0
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const typing = event.target instanceof HTMLElement && event.target.closest('input, select')
      if (typing || event.altKey || document.querySelector('dialog[open]')) return
      const key = event.key.toLowerCase()
      // Down moves through the birds found by a search, and scrolls when nothing is asked.
      if (key === 'arrowdown' && (searching || !waiting)) return
      if (key === 'arrowup' && (searching || !canUndo)) return
      // A key that is held down must not answer for a whole row of birds.
      if (event.repeat) {
        if (key === 'arrowdown' || key === 'arrowup') event.preventDefault() // nor scroll the page
        return
      }
      const kind = KEYS[key]
      if (key === 'z') undo()
      else if (event.ctrlKey || event.metaKey) return
      else if (key === 'arrowup') undo()
      else if (/^[1-5]$/.test(key)) choose(Number(key) - 1)
      else if (kind === 'yes') choose(0)
      else if (kind && kind !== 'pick') {
        if (offered.includes(kind)) answer({ kind })
      } else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [answer, undo, choose, offered, searching, waiting, canUndo])

  // No bird on that photo waits: its own page shows why.
  if (review.missing) return <Navigate to={`/photos/${photoId}`} replace />

  const toReview = list === 'to_review'
  const toName = counts ? counts.wrong_guess + counts.not_sure : 0
  const ready = review.status === 'ready'
  return (
    <div className={`bird-theme ${styles.page}`} style={themeStyle(bird?.theme ?? null)}>
      <HeaderStrip
        title={current ? `${toReview ? 'Review' : LIST_NAMES[list]} · ${queue.length}` : 'Review'}
        documentTitle="Review"
      />
      <ReviewTabs list={list} counts={counts} />
      {review.status === 'loading' && <PlaceholderBlocks variant="cards" />}
      {review.status === 'error' && (
        <PageMessage
          title="This page didn't load."
          action={{ label: 'Try again', onClick: review.retry }}
        />
      )}
      {ready && (current || day || canUndo) && (
        <div className={styles.tools}>
          {toReview && <DayFilter day={day} days={days} onDay={onDay} />}
          <button
            type="button"
            className={styles.undo}
            title="Back to the previous bird (up arrow key)"
            aria-keyshortcuts="ArrowUp"
            disabled={!canUndo}
            onClick={undo}
          >
            Undo
            <Key name="↑" large />
          </button>
        </div>
      )}
      {review.message && <MessagePill>{review.message}</MessagePill>}
      {ready && !current && !toReview && (
        <PageMessage
          title={`No birds under "${LIST_NAMES[list]}".`}
          link={{ to: '/review', label: 'To review' }}
        />
      )}
      {ready && !current && toReview && (
        <PageMessage
          title={
            day
              ? `Nothing left to review for ${inText(day)}.`
              : review.done > 0
                ? 'All done. Nothing left to review.'
                : 'Nothing to review.'
          }
          text={
            toName > 0
              ? `${toName === 1 ? '1 bird' : `${toName} birds`} under "No" and "Not sure" still ${toName === 1 ? 'needs' : 'need'} a name, whenever you like.`
              : undefined
          }
          link={{ to: '/photos', label: 'My photos' }}
          action={day ? { label: 'Show every day', onClick: () => onDay(null) } : undefined}
        />
      )}
      {ready && current && bird && (
        <>
          <div className={styles.columns}>
            <SwipeCard
              item={current}
              next={queue[index + 1] ?? null}
              flights={flights}
              returned={returned}
              name={bird.name}
              note={`Identified ${identifiedOn(current)}`}
              photos={current.photo_ids?.length ?? 1}
              canAccept={canAccept}
              canRefuse={offered.includes('no')}
              onYes={() => choose(0)}
              onNo={() => answer({ kind: 'no' })}
              onEnlarge={() => slides.open(index)}
            />
            <AnswerPanel
              bird={bird}
              list={list}
              guesses={guesses}
              onChoose={choose}
              onAnswer={answer}
              searching={searching}
              onSearching={(open) => setSearchingFor(open ? bird.id : null)}
            />
          </div>
          <QueueStrip items={queue} currentId={bird.id} onChoose={show} />
        </>
      )}
      {enlarged && (
        <ZoomViewer
          label={`Enlarged photo: ${enlarged.original_name}`}
          title={enlarged.original_name}
          {...largestPicture(enlarged.detection.photo_id, enlarged.linked_sha256 ?? null)}
          preview={photoThumbUrl(enlarged.detection.photo_id)}
          alt={`Your photo: ${enlarged.original_name}`}
          size={{ width: enlarged.width, height: enlarged.height }}
          overlay={() => (
            <BirdOutlines
              width={enlarged.width}
              height={enlarged.height}
              birds={[
                {
                  detectionId: enlarged.detection.id,
                  box: enlarged.detection.box,
                  pop: toDetectionView(enlarged.detection, 0).theme.pop,
                },
              ]}
            />
          )}
          slide={String(enlarged.detection.id)}
          start={enlarged.detection.box}
          steps={{
            what: 'bird',
            position: `${(slides.index ?? 0) + 1} of ${queue.length}`,
            previous: slides.previous,
            next: slides.next,
          }}
          onClose={() => {
            slides.close()
            goTo(enlarged.detection.id) // the review goes on at the bird on screen
          }}
        />
      )}
      <LiveRegion message={bird ? `Is this a ${bird.name}? ${bird.percent} percent.` : ''} />
    </div>
  )
}
