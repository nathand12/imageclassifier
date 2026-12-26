import type { KeyboardEvent } from 'react'
import type { Box } from '../../types/api'
import type { DetectionView } from '../../types/view'
import styles from './BirdBoxes.module.css'

type Props = {
  width: number // the photo's size in pixels: the box coordinates use the same units
  height: number
  detections: DetectionView[]
  selected: number // index of the selected bird
  onSelect: (index: number) => void
  tagSize?: number // side of the number tag in photo pixels; default 1/20 of the photo
}

// One numbered box per bird, drawn over the photo. Each box is a keyboard-reachable button.
export function BirdBoxes({ width, height, detections, selected, onSelect, tagSize }: Props) {
  // The number tag grows with the photo, so it looks the same size on screen for any photo.
  const tag = tagSize ?? Math.round(Math.max(width, height) / 20)

  // Outside the box, so it never covers a small bird: above it, else below, else in its corner.
  function tagPlace({ x1, y1, y2 }: Box) {
    const x = Math.max(0, Math.min(x1, width - tag))
    if (y1 >= tag) return { x, y: y1 - tag }
    return { x, y: y2 + tag <= height ? y2 : y1 }
  }

  function handleKey(event: KeyboardEvent, index: number) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelect(index)
    }
  }

  return (
    <svg className={styles.overlay} viewBox={`0 0 ${width} ${height}`}>
      {detections.map((bird, index) => (
        <g
          key={bird.id}
          className={`${styles.box} ${index === selected ? styles.selected : ''}`}
          // An SVG group cannot be a <button>, so it gets the role and the keys by hand.
          role="button"
          tabIndex={0}
          aria-pressed={index === selected}
          aria-label={`Bird ${bird.number}: ${bird.name}`}
          onClick={() => onSelect(index)}
          onKeyDown={(event) => handleKey(event, index)}
        >
          <rect
            className={styles.rect}
            x={bird.box.x1}
            y={bird.box.y1}
            width={bird.box.x2 - bird.box.x1}
            height={bird.box.y2 - bird.box.y1}
          />
          <rect
            className={styles.tag}
            {...tagPlace(bird.box)}
            width={tag}
            height={tag}
            rx={tag / 4}
          />
          <text
            className={styles.number}
            x={tagPlace(bird.box).x + tag / 2}
            y={tagPlace(bird.box).y + tag / 2}
            fontSize={tag * 0.7}
          >
            {bird.number}
          </text>
        </g>
      ))}
    </svg>
  )
}
