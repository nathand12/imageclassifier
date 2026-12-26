import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { birdCropUrl } from '../../api/photos'
import type { ReviewItem } from '../../types/api'
import { EnlargeButton } from '../ui/EnlargeButton'
import styles from './SwipeCard.module.css'

type Props = {
  item: ReviewItem
  name: string // of the first guess
  canSwipe: boolean
  canAccept: boolean // false: the guide does not know the first guess
  onYes: () => void
  onNo: () => void
  onEnlarge: () => void
}

const DRAG_STARTS = 6 // px; a smaller movement is a click
const DECIDES = 90 // px to the side that make it an answer
const FLIGHT_MS = 260

type Gone = { item: ReviewItem; from: number; yes: boolean }

// The bird, cut from the original photo. Drag it to the right for yes and to the left for no; a
// click opens the whole photo. The next bird is already there while the old one flies away.
export function SwipeCard({ item, name, canSwipe, canAccept, onYes, onNo, onEnlarge }: Props) {
  const [moved, setMoved] = useState(0)
  const [gone, setGone] = useState<Gone | null>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const dragging = useRef(false)

  useEffect(() => {
    if (!gone) return
    const timer = setTimeout(() => setGone(null), FLIGHT_MS)
    return () => clearTimeout(timer)
  }, [gone])

  function handleDown(event: PointerEvent) {
    dragging.current = false
    if (event.button === 0 && canSwipe) start.current = { x: event.clientX, y: event.clientY }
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
    if (Math.abs(moved) < DECIDES || (yes && !canAccept)) return
    setGone({ item, from: moved, yes })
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

  const strength = Math.min(1, Math.abs(moved) / DECIDES)
  return (
    <div className={styles.place}>
      <div
        className={`${styles.card} ${canSwipe ? styles.swipes : ''} ${moved ? styles.dragged : ''}`}
        style={moved ? { transform: `translateX(${moved}px) rotate(${moved / 40}deg)` } : undefined}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleCancel}
        onMouseDown={(event) => event.preventDefault()} // no text selection, no image drag
        onClickCapture={stopClickAfterDrag}
      >
        <Picture item={item} alt={`Your photo, maybe a ${name}`} />
        <EnlargeButton what="your photo" onClick={onEnlarge} />
        {moved !== 0 && (
          <span
            className={`${styles.stamp} ${moved > 0 ? styles.yes : styles.no}`}
            style={{ opacity: strength }}
            aria-hidden="true"
          >
            {moved > 0 ? 'YES' : 'NO'}
          </span>
        )}
      </div>
      {gone && (
        <div
          key={gone.item.detection.id}
          className={`${styles.card} ${styles.gone}`}
          style={{ '--from': `${gone.from}px`, '--to': gone.yes ? '110%' : '-110%' } as object}
          aria-hidden="true"
        >
          <Picture item={gone.item} alt="" />
        </div>
      )}
    </div>
  )
}

// The box around the bird uses the same trick as on the photo's own page: the view box is the
// size of the picture, so it lies exactly on it.
function Picture({ item, alt }: { item: ReviewItem; alt: string }) {
  const { crop, detection } = item
  const { x1, y1, x2, y2 } = detection.box
  return (
    <>
      <img key={detection.id} src={birdCropUrl(detection.id)} alt={alt} draggable={false} />
      <svg
        className={styles.overlay}
        viewBox={`${crop.x1} ${crop.y1} ${crop.x2 - crop.x1} ${crop.y2 - crop.y1}`}
        aria-hidden="true"
      >
        <rect className={styles.halo} x={x1} y={y1} width={x2 - x1} height={y2 - y1} />
        <rect className={styles.box} x={x1} y={y1} width={x2 - x1} height={y2 - y1} />
      </svg>
    </>
  )
}
