import { useEffect, useRef } from 'react'
import { birdCropUrl } from '../../api/photos'
import type { ReviewItem } from '../../types/api'
import styles from './QueueStrip.module.css'

type Props = {
  items: ReviewItem[] // in a fixed order: choosing one does not move it
  currentId: number // the detection id of the bird on screen
  onChoose: (detectionId: number) => void
}

// All birds of the list as small pictures. A click, or an arrow, shows that bird and changes nothing.
export function QueueStrip({ items, currentId, onChoose }: Props) {
  const list = useRef<HTMLUListElement>(null)
  const at = items.findIndex((item) => item.detection.id === currentId)

  // The current picture stays in sight. Not scrollIntoView: that would move the page too.
  useEffect(() => {
    const row = list.current
    const print = row?.children[at] as HTMLElement | undefined
    if (!row || !print) return
    const left = print.offsetLeft - row.offsetLeft
    const hidden =
      left < row.scrollLeft || left + print.offsetWidth > row.scrollLeft + row.clientWidth
    if (hidden)
      row.scrollTo?.({ left: left - (row.clientWidth - print.offsetWidth) / 2, behavior: 'smooth' })
  }, [at, items])

  const step = (by: -1 | 1, label: string) => {
    const to = items[at + by]
    return (
      <button
        type="button"
        className={styles.step}
        aria-label={label}
        disabled={!to}
        onClick={() => to && onChoose(to.detection.id)}
      >
        <span aria-hidden="true">{by < 0 ? '‹' : '›'}</span>
      </button>
    )
  }

  return (
    <nav className={styles.strip} aria-label="Birds in this tab">
      {step(-1, 'Previous bird')}
      <ul ref={list} className={styles.list}>
        {items.map(({ detection, original_name }, i) => (
          <li key={detection.id}>
            <button
              type="button"
              className={`${styles.print} ${i === at ? styles.current : ''}`}
              aria-current={i === at || undefined}
              aria-label={`${(detection.confirmed ?? detection.top[0])?.common_name ?? 'Unknown bird'}, ${original_name}`}
              onClick={() => onChoose(detection.id)}
            >
              <img src={birdCropUrl(detection.id)} alt="" loading="lazy" />
            </button>
          </li>
        ))}
      </ul>
      {step(1, 'Next bird')}
    </nav>
  )
}
