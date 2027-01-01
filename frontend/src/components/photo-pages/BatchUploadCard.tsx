import { useEffect, useMemo, useRef } from 'react'
import type { UploadQueue } from '../../hooks/useUploadQueue'
import { dayOf } from '../../lib/format'
import { countUploads, groupLine, orderUploads, progressLine } from '../../lib/uploadQueue'
import { PillButton } from '../ui/PillButton'
import { TextLink } from '../ui/TextLink'
import { BatchRow } from './BatchRow'
import styles from './BatchUploadCard.module.css'

type Props = {
  uploads: UploadQueue // the folder upload queue, owned by SignedInApp
  reveal: number // counts up when photos were just added: the card scrolls into view
}

// The folder upload: one line and a bar for the whole batch, the buttons that fit its
// state, and a row per photo in a box that scrolls by itself.
export function BatchUploadCard({ uploads, reveal }: Props) {
  const { items, stopped } = uploads
  const card = useRef<HTMLElement>(null)

  // The card sits under the big picture box, so a new batch could start out of sight.
  useEffect(() => {
    if (reveal > 0) card.current?.scrollIntoView?.({ block: 'nearest' })
  }, [reveal])

  const counts = useMemo(() => countUploads(items), [items])
  const groups = useMemo(() => groupLine(items), [items])
  const rows = useMemo(() => orderUploads(items), [items])

  const active = counts.uploading > 0 || (!stopped && counts.waiting > 0)
  const percent = counts.total ? Math.round((counts.settled / counts.total) * 100) : 0

  return (
    <section ref={card} className={styles.card} aria-label="Folder upload">
      <h2 className={styles.label}>FOLDER UPLOAD</h2>
      <p className={styles.line}>{progressLine(counts)}</p>
      {!active && groups && (
        <p className={styles.line}>
          {groups} <TextLink to="/photos/groups">See the groups</TextLink>
        </p>
      )}
      <div
        className={styles.track}
        role="progressbar"
        aria-label="Photos done"
        aria-valuemin={0}
        aria-valuemax={counts.total}
        aria-valuenow={counts.settled}
      >
        <div className={styles.bar} style={{ width: `${percent}%` }} />
      </div>

      <div className={styles.actions}>
        {active && <PillButton onClick={uploads.stop}>Stop</PillButton>}
        {stopped && counts.waiting > 0 && <PillButton onClick={uploads.resume}>Resume</PillButton>}
        {counts.failed > 0 && <PillButton onClick={uploads.retryFailed}>Retry failed</PillButton>}
        {!active && <PillButton onClick={uploads.clear}>Clear</PillButton>}
        <span className={styles.links}>
          {counts.needReview > 0 && (
            <TextLink to={`/review?day=${dayOf(new Date())}`}>Review today's</TextLink>
          )}
          <TextLink to="/photos">My photos</TextLink>
        </span>
      </div>

      {/* tabIndex: a box that scrolls must be reachable with the keyboard. */}
      <ul className={styles.rows} tabIndex={0} aria-label="Photos in this upload">
        {rows.map((item) => (
          <BatchRow
            key={`${item.id}:${item.state}`}
            item={item}
            stopped={stopped}
            onRetry={uploads.retry}
            onKeepBoth={uploads.keepBoth}
          />
        ))}
      </ul>
    </section>
  )
}
