import type { KeyboardEvent, PointerEvent } from 'react'
import { SIDEBAR, setPreferences, usePreferences } from '../lib/preferences'
import styles from './Splitter.module.css'

const STEP = 24 // px for one press of an arrow key

// The dashed divider between the two pages. Drag it, or use the arrow keys, to resize the left
// page. Dragging it to the edge, Enter or a double click folds the left page away and back.
export function Splitter() {
  const { sidebarWidth } = usePreferences()

  function resize(width: number) {
    const folded = width < SIDEBAR.min / 2
    const next = folded ? 0 : Math.min(SIDEBAR.max, Math.max(SIDEBAR.min, Math.round(width)))
    if (next !== sidebarWidth) setPreferences({ sidebarWidth: next })
  }

  const fold = () => resize(sidebarWidth === 0 ? SIDEBAR.start : 0)

  function handleMove(event: PointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    const paper = event.currentTarget.parentElement
    if (!paper) return
    // The CSS makes everything on the paper this much larger on a very large window.
    const scale = Number(getComputedStyle(paper).getPropertyValue('--window')) || 1
    resize((event.clientX - paper.getBoundingClientRect().left) / scale)
  }

  function handleKey(event: KeyboardEvent) {
    if (event.key === 'ArrowLeft') resize(sidebarWidth <= SIDEBAR.min ? 0 : sidebarWidth - STEP)
    else if (event.key === 'ArrowRight') resize(Math.max(SIDEBAR.min, sidebarWidth + STEP))
    else if (event.key === 'Enter') fold()
    else return
    event.preventDefault()
  }

  return (
    <div
      className={styles.splitter}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the side panel"
      aria-valuemin={0}
      aria-valuemax={SIDEBAR.max}
      aria-valuenow={sidebarWidth}
      title="Drag to resize, double-click to hide or show"
      tabIndex={0}
      onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
      onMouseDown={(event) => event.preventDefault()} // a drag must not select text
      onPointerMove={handleMove}
      onKeyDown={handleKey}
      onDoubleClick={fold}
    />
  )
}
