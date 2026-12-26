import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import styles from './FixedCard.module.css'
import { TextDialog } from './TextDialog'

type Props = {
  label: string
  area: string // its place in the page's grid
  shade?: 'paper' | 'soft' | 'soft2' | 'deep' // deep has white text
  empty?: string // shown instead of the children when there is nothing to tell
  aside?: ReactNode // at the end of the heading row
  children?: ReactNode
}

// A card whose place and size come from the page's grid, never from its text. Text that does not
// fit fades out, and "Read more" opens all of it over the page, so nothing else moves.
export function FixedCard({ label, area, shade = 'paper', empty, aside, children }: Props) {
  const body = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const [cut, setCut] = useState(false)
  const [open, setOpen] = useState(false)

  useLayoutEffect(() => {
    const box = body.current
    if (!box || !content.current) return
    const measure = () => setCut(box.scrollHeight > box.clientHeight + 2)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    observer.observe(content.current)
    return () => observer.disconnect()
  }, [])

  return (
    <section className={`${styles.card} ${styles[shade]}`} style={{ gridArea: area }}>
      <div className={styles.head}>
        <h2 className={styles.label}>{label}</h2>
        {aside}
        {cut && (
          <button
            type="button"
            className={styles.more}
            onClick={() => setOpen(true)}
            aria-label={`Read more: ${label}`}
          >
            Read more
          </button>
        )}
      </div>
      <div ref={body} className={`${styles.body} ${cut ? styles.cut : ''}`}>
        <div ref={content} className={styles.content}>
          {empty ? <p className={styles.empty}>{empty}</p> : children}
        </div>
      </div>
      {open && (
        <TextDialog title={label} onClose={() => setOpen(false)}>
          {children}
        </TextDialog>
      )}
    </section>
  )
}
