import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react'
import type { PhotoView } from '../../types/view'
import { PillButton } from '../ui/PillButton'
import { BirdBoxes } from './BirdBoxes'
import styles from './PhotoViewer.module.css'

type Props = {
  photo: PhotoView
  selected: number // index of the selected bird; -1 when the photo has none
  onSelect: (index: number) => void
  onClose: () => void
}

// A spot of the photo (0 to 1 across and down) and the place on screen it should be at.
type Anchor = { across: number; down: number; screenX: number; screenY: number }
type View = { zoom: number; anchor: Anchor | null }

const STEP = 1.5 // one press of + or -
const TAG = 24 // the number tag, in screen pixels at any zoom
const BIRD_FILLS = 0.5 // "Zoom to bird" makes the bird this much of the window
const DRAG_STARTS = 4 // screen pixels; a smaller movement is still a click

// The photo in the whole window. Zoom 1 shows all of it; the wheel, the buttons and + - 0 change that.
// A zoomed photo moves by dragging or scrolling. A modal <dialog> brings Escape and the focus handling.
export function PhotoViewer({ photo, selected, onSelect, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const area = useRef<HTMLDivElement>(null) // the part that scrolls
  const stage = useRef<HTMLDivElement>(null) // the photo with its boxes
  const dragged = useRef(0) // how far the mouse moved since it was pressed
  const [areaSize, setAreaSize] = useState({ width: 0, height: 0 })
  const [view, setView] = useState<View>({ zoom: 1, anchor: null })
  const [showBoxes, setShowBoxes] = useState(true)

  // Screen pixels per photo pixel when the whole photo is in view.
  const fit = Math.min(areaSize.width / photo.width, areaSize.height / photo.height) || 1
  const maxZoom = Math.max(4, 2 / fit) // at least up to two screen pixels per photo pixel
  const scale = fit * view.zoom
  const bird = photo.detections[selected] ?? null

  useLayoutEffect(() => {
    dialog.current?.showModal()
    const measure = () => {
      const box = area.current?.getBoundingClientRect()
      if (box) setAreaSize({ width: box.width, height: box.height })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  // After a change of zoom, scroll so that the anchor is back at its place on screen.
  useLayoutEffect(() => {
    if (!view.anchor || !area.current || !stage.current) return
    const { across, down, screenX, screenY } = view.anchor
    const box = stage.current.getBoundingClientRect()
    area.current.scrollLeft += box.left + across * box.width - screenX
    area.current.scrollTop += box.top + down * box.height - screenY
  }, [view])

  // The wheel zooms at the mouse. React's own wheel handler cannot stop the page from scrolling.
  useEffect(() => {
    const element = area.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const anchor = anchorAt(event.clientX, event.clientY)
      const factor = Math.exp(-event.deltaY * 0.002)
      setView((old) => ({ zoom: clamp(old.zoom * factor, maxZoom), anchor }))
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [maxZoom])

  function anchorAt(screenX: number, screenY: number): Anchor | null {
    const box = stage.current?.getBoundingClientRect()
    if (!box || !box.width || !box.height) return null
    return {
      across: (screenX - box.left) / box.width,
      down: (screenY - box.top) / box.height,
      screenX,
      screenY,
    }
  }

  function areaCenter() {
    const box = area.current?.getBoundingClientRect()
    return box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: 0, y: 0 }
  }

  function zoomBy(factor: number) {
    const center = areaCenter()
    const anchor = anchorAt(center.x, center.y)
    setView((old) => ({ zoom: clamp(old.zoom * factor, maxZoom), anchor }))
  }

  // Puts a bird in the middle of the window.
  function centerBird(index: number, zoom: number) {
    const box = photo.detections[index]?.box
    if (!box) return
    const center = areaCenter()
    const anchor = {
      across: (box.x1 + box.x2) / 2 / photo.width,
      down: (box.y1 + box.y2) / 2 / photo.height,
      screenX: center.x,
      screenY: center.y,
    }
    setView({ zoom: clamp(zoom, maxZoom), anchor })
  }

  function zoomToBird() {
    if (!bird) return
    const { x1, y1, x2, y2 } = bird.box
    const zoom = Math.min(
      (areaSize.width * BIRD_FILLS) / ((x2 - x1) * fit),
      (areaSize.height * BIRD_FILLS) / ((y2 - y1) * fit),
    )
    centerBird(selected, zoom)
  }

  // The previous or next bird, around the end. A zoomed photo moves to it.
  function step(by: number) {
    const count = photo.detections.length
    const next = (selected + by + count) % count
    onSelect(next)
    if (view.zoom > 1) centerBird(next, view.zoom)
  }

  function handleKey(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === '+' || event.key === '=') zoomBy(STEP)
    else if (event.key === '-') zoomBy(1 / STEP)
    else if (event.key === '0') setView({ zoom: 1, anchor: null })
  }

  // Dragging with the mouse; a finger scrolls the photo by itself.
  function handleMove(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || !(event.buttons & 1) || !area.current) return
    dragged.current += Math.abs(event.movementX) + Math.abs(event.movementY)
    area.current.scrollLeft -= event.movementX
    area.current.scrollTop -= event.movementY
  }

  // Letting go after a drag must not select the bird under the mouse.
  function stopClickAfterDrag(event: MouseEvent) {
    if (event.detail > 0 && dragged.current > DRAG_STARTS) event.stopPropagation()
  }

  return (
    <dialog
      ref={dialog}
      className={styles.viewer}
      aria-label={`Enlarged photo: ${photo.fileName}`}
      onClose={onClose}
      onKeyDown={handleKey}
    >
      <div className={styles.bar}>
        {bird && (
          <p className={styles.name} aria-live="polite">
            {bird.number} {bird.name}
          </p>
        )}
        <div className={styles.buttons}>
          {photo.detections.length > 1 && (
            <>
              <PillButton onClick={() => step(-1)}>Previous bird</PillButton>
              <PillButton onClick={() => step(1)}>Next bird</PillButton>
            </>
          )}
          {bird && <PillButton onClick={zoomToBird}>Zoom to bird</PillButton>}
          <PillButton onClick={() => zoomBy(1 / STEP)} disabled={view.zoom <= 1}>
            Zoom out
          </PillButton>
          <PillButton onClick={() => zoomBy(STEP)} disabled={view.zoom >= maxZoom}>
            Zoom in
          </PillButton>
          <PillButton onClick={() => setView({ zoom: 1, anchor: null })} disabled={view.zoom === 1}>
            Whole photo
          </PillButton>
          {bird && (
            <PillButton onClick={() => setShowBoxes(!showBoxes)}>
              {showBoxes ? 'Hide boxes' : 'Show boxes'}
            </PillButton>
          )}
          <PillButton onClick={() => dialog.current?.close()}>Close</PillButton>
        </div>
      </div>
      <div
        ref={area}
        className={`${styles.area} ${view.zoom > 1 ? styles.zoomed : ''}`}
        onPointerDown={() => (dragged.current = 0)}
        onPointerMove={handleMove}
        onClickCapture={stopClickAfterDrag}
      >
        <div
          ref={stage}
          className={styles.stage}
          style={{ width: photo.width * scale, height: photo.height * scale }}
        >
          <img src={photo.fileUrl} alt={`Your photo: ${photo.fileName}`} draggable={false} />
          {bird && showBoxes && (
            <BirdBoxes
              width={photo.width}
              height={photo.height}
              detections={photo.detections}
              selected={selected}
              onSelect={onSelect}
              tagSize={TAG / scale}
            />
          )}
        </div>
      </div>
    </dialog>
  )
}

function clamp(zoom: number, max: number): number {
  return Math.min(max, Math.max(1, zoom))
}
