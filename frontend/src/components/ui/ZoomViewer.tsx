import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent, PointerEvent, ReactNode } from 'react'
import { setPreferences, usePreferences } from '../../lib/preferences'
import { WindowButtons } from '../WindowButtons'
import { PillButton } from './PillButton'
import styles from './ZoomViewer.module.css'

type Area = { x1: number; y1: number; x2: number; y2: number } // pixels of the picture

// What the buttons of a viewer can do with the picture.
export type Zoom = {
  fill: (area: Area) => void // zoom in until the area fills half of the window
  center: (area: Area) => void // move a zoomed picture to the area; the whole picture stays put
}

// The way to the pictures before and after this one, with the buttons at the sides and the arrow
// keys.
export type Steps = {
  what: string // "photo"
  position?: string // "3 of 125"
  previous: (() => void) | null // null: this is the first
  next: (() => void) | null
  ahead?: string[] // pictures to load now, so that they are there when they are needed
}

type Props = {
  label: string // names the window for screen readers
  title: ReactNode // at the start of the bar
  src: string
  slide?: string // names the picture where several can have the same `src`
  fallback?: string // a smaller version for when `src` cannot be read
  reduced?: boolean // `src` itself is a smaller version
  preview?: string // a smaller version, shown until `src` has loaded
  alt: string
  size?: { width: number; height: number } // the picture's pixels; read from the picture without it
  start?: Area // begins zoomed in on this part instead of showing the whole picture
  steps?: Steps
  tools?: (zoom: Zoom) => ReactNode // more buttons, before the zoom buttons
  // The boxes around the birds, drawn over the picture, with a button to hide them.
  overlay?: (scale: number) => ReactNode // scale = screen px per picture px
  caption?: ReactNode // under the picture
  onKey?: (key: string) => void // keys the viewer itself does not use
  onClose: () => void
}

// A spot of the picture (0 to 1 across and down) and the place on screen it should be at.
type Anchor = { across: number; down: number; screenX: number; screenY: number }
type View = { zoom: number; anchor: Anchor | null }

const WHOLE: View = { zoom: 1, anchor: null }
const STEP = 2 // one press of + or -
const DEEPEST = 32 // screen pixels per picture pixel: every pixel is a large square
const CRISP = 16 // from here on the pixels are shown as they are, without smoothing
const FILL = 0.5 // `fill` makes the area this much of the window
const DRAG_STARTS = 4 // screen pixels; a smaller movement is still a click

const PREVIEW_ONLY = 'Preview. The full photo is in a folder that the app cannot reach now.'
const SMALL = 640 // pixels on the long side

// "6240 × 4160 pixels". Says when a picture has no more detail to show.
function pixels({ width, height }: { width: number; height: number }): string {
  const small = Math.max(width, height) <= SMALL ? ' (a small picture)' : ''
  return `${width} × ${height} pixels${small}`
}

const clamp = (zoom: number, max: number) => Math.min(max, Math.max(1, zoom))

// A picture in the whole window. Zoom 1 shows all of it; the wheel, the buttons and + - 0 change
// that. A zoomed picture moves by dragging or scrolling. A modal <dialog> brings Escape and the
// focus handling.
export function ZoomViewer(props: Props) {
  const {
    label,
    title,
    fallback,
    reduced,
    preview,
    alt,
    size,
    start,
    steps,
    tools,
    overlay,
    caption,
    onKey,
    onClose,
  } = props
  const { showBoxes } = usePreferences()
  const dialog = useRef<HTMLDialogElement>(null)
  const area = useRef<HTMLDivElement>(null) // the part that scrolls
  const stage = useRef<HTMLDivElement>(null) // the picture with its overlay
  const dragged = useRef(0) // how far the mouse moved since it was pressed
  const [areaSize, setAreaSize] = useState({ width: 0, height: 0 })
  const [view, setView] = useState<View>(WHOLE)
  const [natural, setNatural] = useState({ width: 4, height: 3 })
  const [loadedSrc, setLoadedSrc] = useState('') // the picture that is shown in full quality
  const [missing, setMissing] = useState('') // the picture that could not be read
  const [started, setStarted] = useState(!start)

  // Another picture is shown whole again.
  const slide = props.slide ?? props.src
  const [shownSlide, setShownSlide] = useState(slide)
  if (shownSlide !== slide) {
    setShownSlide(slide)
    setView(WHOLE)
    setStarted(!start)
  }

  const ahead = steps?.ahead?.join('\n')
  useEffect(() => {
    for (const url of ahead?.split('\n') ?? []) if (url) new Image().src = url
  }, [ahead])

  const lost = missing === props.src && fallback !== undefined
  const src = lost ? fallback : props.src
  const picture = size ?? natural
  // Screen pixels per picture pixel when the whole picture is in view.
  const fit = Math.min(areaSize.width / picture.width, areaSize.height / picture.height) || 1
  const maxZoom = Math.max(4, DEEPEST / fit)
  const closeUp = Math.max(4, 2 / fit) // as far as the viewer goes by itself, for a tiny bird
  const scale = fit * view.zoom

  useLayoutEffect(() => {
    dialog.current?.showModal()
    const measure = () => {
      const box = area.current?.getBoundingClientRect()
      if (box) setAreaSize({ width: box.width, height: box.height })
    }
    measure()
    window.addEventListener('resize', measure)
    // The bar above can take another line when its text changes. (Tests have no ResizeObserver.)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    if (area.current) observer?.observe(area.current)
    return () => {
      window.removeEventListener('resize', measure)
      observer?.disconnect()
    }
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
      // Pinching on a touchpad comes as small steps with Ctrl.
      const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.003))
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

  function show({ x1, y1, x2, y2 }: Area, zoom: number) {
    const center = areaCenter()
    const anchor = {
      across: (x1 + x2) / 2 / picture.width,
      down: (y1 + y2) / 2 / picture.height,
      screenX: center.x,
      screenY: center.y,
    }
    setView({ zoom: clamp(zoom, maxZoom), anchor })
  }

  const zoom: Zoom = {
    fill: (part) =>
      show(
        part,
        Math.min(
          (areaSize.width * FILL) / ((part.x2 - part.x1) * fit),
          (areaSize.height * FILL) / ((part.y2 - part.y1) * fit),
          closeUp,
        ),
      ),
    center: (part) => {
      if (view.zoom > 1) show(part, view.zoom)
    },
  }

  // Once the size of the window is known (allowed during render, React re-runs it at once).
  if (start && !started && areaSize.width > 0) {
    setStarted(true)
    zoom.fill(start)
  }

  function handleKey(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === '+' || event.key === '=') zoomBy(STEP)
    else if (event.key === '-') zoomBy(1 / STEP)
    else if (event.key === '0') setView(WHOLE)
    else if (steps && event.key === 'ArrowLeft') steps.previous?.()
    else if (steps && event.key === 'ArrowRight') steps.next?.()
    else onKey?.(event.key)
  }

  // On the window: a button that was pressed and then went away takes the focus with it.
  useEffect(() => {
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  })

  // Dragging with the mouse; a finger scrolls the picture by itself.
  function handleMove(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || !(event.buttons & 1) || !area.current) return
    dragged.current += Math.abs(event.movementX) + Math.abs(event.movementY)
    area.current.scrollLeft -= event.movementX
    area.current.scrollTop -= event.movementY
  }

  // Letting go after a drag must not press what is under the mouse.
  function stopClickAfterDrag(event: MouseEvent) {
    if (event.detail > 0 && dragged.current > DRAG_STARTS) event.stopPropagation()
  }

  return (
    <dialog ref={dialog} className={styles.viewer} aria-label={label} onClose={onClose}>
      <div className={styles.bar}>
        <div className={styles.controls}>
          <p className={styles.title} aria-live="polite">
            {title}
          </p>
          {steps?.position && <span className={styles.position}>{steps.position}</span>}
          <span className={styles.pixels}>
            {loadedSrc !== src
              ? 'Loading the full picture…'
              : lost || reduced
                ? PREVIEW_ONLY
                : pixels(size ?? natural)}
          </span>
          <div className={styles.buttons}>
            {tools?.(zoom)}
            {overlay && (
              <PillButton onClick={() => setPreferences({ showBoxes: !showBoxes })}>
                {showBoxes ? 'Hide boxes' : 'Show boxes'}
              </PillButton>
            )}
            <PillButton onClick={() => zoomBy(1 / STEP)} disabled={view.zoom <= 1}>
              Zoom out
            </PillButton>
            <PillButton onClick={() => zoomBy(STEP)} disabled={view.zoom >= maxZoom}>
              Zoom in
            </PillButton>
            <PillButton onClick={() => setView(WHOLE)} disabled={view.zoom === 1}>
              Whole picture
            </PillButton>
            <PillButton onClick={() => dialog.current?.close()}>Close</PillButton>
          </div>
        </div>
        <WindowButtons onPaper />
      </div>
      <div className={styles.middle}>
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
            style={{
              width: picture.width * scale,
              height: picture.height * scale,
              backgroundImage: preview ? `url("${preview}")` : undefined,
            }}
          >
            <img
              key={src}
              src={src}
              alt={alt}
              draggable={false}
              style={{ imageRendering: scale >= CRISP ? 'pixelated' : undefined }}
              onError={() => setMissing(src)}
              onLoad={({ currentTarget: image }) => {
                setNatural({ width: image.naturalWidth, height: image.naturalHeight })
                setLoadedSrc(src)
              }}
            />
            {showBoxes && overlay?.(scale)}
          </div>
        </div>
        {steps && (
          <>
            <StepButton label={`Previous ${steps.what}`} onStep={steps.previous} />
            <StepButton label={`Next ${steps.what}`} onStep={steps.next} forward />
          </>
        )}
      </div>
      {caption && <div className={styles.caption}>{caption}</div>}
    </dialog>
  )
}

type StepProps = { label: string; onStep: (() => void) | null; forward?: boolean }

// Not `disabled` at the end of the list: the button would lose the focus.
function StepButton({ label, onStep, forward = false }: StepProps) {
  return (
    <button
      type="button"
      className={`${styles.step} ${forward ? styles.forward : ''}`}
      aria-label={label}
      aria-disabled={onStep === null}
      title={`${label} (${forward ? '→' : '←'})`}
      onClick={() => onStep?.()}
    >
      <svg width="22" height="22" viewBox="0 0 16 16" fill="none" stroke="currentColor">
        <path d={forward ? 'M5.5 2.5 11 8l-5.5 5.5' : 'M10.5 2.5 5 8l5.5 5.5'} strokeWidth="2.2" />
      </svg>
    </button>
  )
}
