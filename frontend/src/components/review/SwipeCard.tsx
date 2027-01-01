import { useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { birdCropUrl, photoThumbUrl } from '../../api/photos'
import type { Answer } from '../../hooks/useReview'
import type { ReviewItem } from '../../types/api'
import { EnlargeButton } from '../ui/EnlargeButton'
import styles from './SwipeCard.module.css'

// An answered bird on its way out, with the answer stamped on it.
export type Flight = { item: ReviewItem; kind: Answer['kind']; stamp: string }

type Props = {
  item: ReviewItem
  next: ReviewItem | null // lies under the card, so it is there at once
  flights: Flight[]
  returned: boolean // the bird came back with Undo, or was chosen
  name: string // of the first guess
  note: string // written on the picture: when it was identified
  photos: number // of the group on which this bird waits; one answer is for all of them
  canAccept: boolean // false: the guide does not know the first guess, or it has that name already
  canRefuse: boolean // false: the user said no already
  onYes: () => void
  onNo: () => void
  onEnlarge: () => void
}

const DRAG_STARTS = 6 // px; a smaller movement is a click
const DECIDES = 90 // px to the side that make it an answer

// A pile of birds, cut from the original photos. Drag the top one to the right for yes and to the
// left for no; a click opens the whole photo.
//
// A bird keeps its element from the bottom of the pile to the end of its flight, so every step is
// one smooth CSS transition. That only works if the elements never change places in the page:
// they are sorted by id, and z-index says which one is on top.
export function SwipeCard({
  item,
  next,
  flights,
  returned,
  name,
  note,
  photos,
  canAccept,
  canRefuse,
  onYes,
  onNo,
  onEnlarge,
}: Props) {
  const [moved, setMoved] = useState(0)
  const start = useRef<{ x: number; y: number } | null>(null)
  const dragging = useRef(false)

  const flying = flights.filter((flight) => flight.item.detection.id !== item.detection.id)
  const used = [item, ...flying.map((flight) => flight.item)].map((each) => each.detection.id)
  const pile: { item: ReviewItem; flight?: Flight }[] = [{ item }, ...flying.map(toCard)]
  if (next && !used.includes(next.detection.id)) pile.push({ item: next })
  pile.sort((a, b) => a.item.detection.id - b.item.detection.id)

  function handleDown(event: PointerEvent) {
    dragging.current = false
    if (event.button === 0) start.current = { x: event.clientX, y: event.clientY }
  }

  function handleMove(event: PointerEvent<HTMLDivElement>) {
    if (!start.current) return
    const x = event.clientX - start.current.x
    if (!dragging.current) {
      if (Math.abs(x) < DRAG_STARTS) return
      dragging.current = true
      event.currentTarget.setPointerCapture?.(event.pointerId)
    }
    setMoved(x)
  }

  function handleUp() {
    if (!start.current) return
    start.current = null
    setMoved(0)
    const yes = moved > 0
    if (Math.abs(moved) < DECIDES || !(yes ? canAccept : canRefuse)) return
    if (yes) onYes()
    else onNo()
  }

  function handleCancel() {
    start.current = null
    setMoved(0)
  }

  // Letting go after a drag must not press the button under the pointer.
  function stopClickAfterDrag(event: MouseEvent) {
    if (dragging.current && event.detail > 0) event.stopPropagation()
  }

  return (
    <div
      className={`${styles.place} ${styles.swipes} ${moved ? styles.dragged : ''}`}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleCancel}
      onMouseDown={(event) => event.preventDefault()} // no text selection, no image drag
      onClickCapture={stopClickAfterDrag}
    >
      {pile.map(({ item: each, flight }) => {
        const front = each === item
        const state = flight
          ? `${styles.flying} ${styles[flight.kind]}`
          : front
            ? `${styles.front} ${returned ? styles.returned : ''}`
            : styles.under
        return (
          <div
            key={each.detection.id}
            className={`${styles.card} ${state}`}
            style={
              front && moved
                ? { transform: `translateX(${moved}px) rotate(${moved / 40}deg)` }
                : undefined
            }
            aria-hidden={!front || undefined}
          >
            <Picture item={each} alt={front ? `Your photo, maybe a ${name}` : ''} />
            {front && <span className={styles.note}>{note}</span>}
            {front && photos > 1 && (
              <span className={styles.photos}>{photos} photos of this bird, one answer</span>
            )}
            {front && <EnlargeButton what="your photo" onClick={onEnlarge} />}
            {front && moved !== 0 && (
              <Stamp
                kind={moved > 0 ? 'yes' : 'no'}
                text={moved > 0 ? 'YES' : 'NO'}
                strength={Math.min(1, Math.abs(moved) / DECIDES)}
              />
            )}
            {flight && <Stamp kind={flight.kind} text={flight.stamp} strength={1} />}
          </div>
        )
      })}
    </div>
  )
}

const toCard = (flight: Flight) => ({ item: flight.item, flight })

function Stamp({ kind, text, strength }: { kind: string; text: string; strength: number }) {
  const side = kind === 'yes' || kind === 'pick' ? styles.good : styles.bad
  return (
    <span className={`${styles.stamp} ${side}`} style={{ opacity: strength }} aria-hidden="true">
      {text}
    </span>
  )
}

// The box around the bird uses the same trick as on the photo's own page: the view box is the
// size of the picture, so it lies exactly on it. The same part of the small picture is there at
// once, until the sharp one has arrived and covers it.
function Picture({ item, alt }: { item: ReviewItem; alt: string }) {
  const { crop, detection } = item
  const { x1, y1, x2, y2 } = detection.box
  const area = { x: crop.x1, y: crop.y1, width: crop.x2 - crop.x1, height: crop.y2 - crop.y1 }
  const view = `${area.x} ${area.y} ${area.width} ${area.height}`
  return (
    <>
      <svg className={styles.overlay} viewBox={view} aria-hidden="true">
        <svg {...area} viewBox={view}>
          <image
            href={photoThumbUrl(detection.photo_id)}
            width={item.width}
            height={item.height}
            preserveAspectRatio="none"
          />
        </svg>
      </svg>
      <img src={birdCropUrl(detection.id)} alt={alt} draggable={false} />
      <svg className={styles.overlay} viewBox={view} aria-hidden="true">
        <rect className={styles.halo} x={x1} y={y1} width={x2 - x1} height={y2 - y1} />
        <rect className={styles.box} x={x1} y={y1} width={x2 - x1} height={y2 - y1} />
      </svg>
    </>
  )
}
