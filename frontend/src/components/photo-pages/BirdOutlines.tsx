import type { OutlinedBird } from '../../types/view'
import styles from './BirdOutlines.module.css'

type Props = {
  width: number // the photo's size in pixels: the boxes use the same units
  height: number
  birds: OutlinedBird[]
}

// A box around each bird on an enlarged photo, in the bird's color. Only to look at: where a bird
// can be chosen, BirdBoxes draws them.
export function BirdOutlines({ width, height, birds }: Props) {
  return (
    <svg className={styles.overlay} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {birds.map(({ detectionId, box, pop }) => {
        const place = { x: box.x1, y: box.y1, width: box.x2 - box.x1, height: box.y2 - box.y1 }
        return (
          <g key={detectionId} data-bird={detectionId}>
            <rect className={styles.halo} {...place} />
            <rect className={styles.box} {...place} style={{ stroke: pop }} />
          </g>
        )
      })}
    </svg>
  )
}
