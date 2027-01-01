import { memo } from 'react'
import { Link } from 'react-router'
import { photoThumbUrl } from '../../api/photos'
import { uploadResult } from '../../lib/uploadQueue'
import type { UploadItem } from '../../lib/uploadQueue'
import styles from './BatchRow.module.css'

type Props = {
  item: UploadItem
  stopped: boolean // the queue is stopped: a waiting photo reads "Not uploaded"
  onRetry: (id: number) => void
  onKeepBoth: (id: number) => void
}

// One photo of a folder upload: a small picture (once the server has one), the file name
// and where it stands. A finished row is a link to its Photo notes, or to the review. Rows are kept cheap,
// because a folder can hold hundreds: no local preview, and a row redraws only when its
// own item changes.
export const BatchRow = memo(function BatchRow({ item, stopped, onRetry, onKeepBoth }: Props) {
  if (item.state === 'done' && item.photo) {
    const result = uploadResult(item.photo)
    return (
      <li className={styles.item}>
        <Link
          to={result.needsReview ? `/review?photo=${item.photo.id}` : `/photos/${item.photo.id}`}
          className={`${styles.row} ${styles.link}`}
        >
          <img
            className={styles.thumb}
            src={photoThumbUrl(item.photo.id)}
            alt=""
            loading="lazy"
            width={44}
            height={33}
          />
          <span className={styles.name}>{item.name}</span>
          <span className={`${styles.state} ${result.kind === 'bird' ? styles.found : ''}`}>
            {result.text}
            {result.needsReview && <span className={styles.review}> · check</span>}
          </span>
        </Link>
      </li>
    )
  }

  if (item.state === 'duplicate' && item.duplicateOf !== null) {
    return (
      <li className={styles.item}>
        <div className={styles.row}>
          <img
            className={styles.thumb}
            src={photoThumbUrl(item.duplicateOf)}
            alt=""
            loading="lazy"
            width={44}
            height={33}
          />
          <span className={styles.name}>{item.name}</span>
          <span className={styles.failed}>
            <Link to={`/photos/${item.duplicateOf}`} className={styles.state}>
              Skipped, already there
            </Link>
            <button
              type="button"
              className={styles.retry}
              onClick={() => onKeepBoth(item.id)}
              aria-label={`Keep both copies of ${item.name}`}
            >
              Keep both
            </button>
          </span>
        </div>
      </li>
    )
  }

  const uploading = item.state === 'uploading'
  return (
    <li className={styles.item}>
      <div className={styles.row}>
        <span className={`${styles.thumb} ${uploading ? styles.busy : ''}`} aria-hidden="true" />
        <span className={styles.name}>{item.name}</span>
        {item.state === 'failed' ? (
          <span className={styles.failed}>
            <span className={styles.state}>{item.error}</span>
            <button
              type="button"
              className={styles.retry}
              onClick={() => onRetry(item.id)}
              aria-label={`Retry ${item.name}`}
            >
              Retry
            </button>
          </span>
        ) : (
          <span className={styles.state}>
            {uploading ? 'Identifying…' : stopped ? 'Not uploaded' : 'Waiting'}
          </span>
        )}
      </div>
    </li>
  )
})
