import { Link } from 'react-router'
import styles from './ProgressNote.module.css'

type Props = {
  spotted: number // birds with a sighting
  total: number | null // birds in the guide; null while unknown (then only `spotted` shows)
}

// "SPOTTED 12 / 540" with a bar, for the left page. Opens the Spotted page.
export function ProgressNote({ spotted, total }: Props) {
  const percent = total ? Math.min(100, Math.round((spotted / total) * 100)) : 0
  return (
    <Link to="/spotted" className={styles.note}>
      <p className={styles.text}>
        {total === null ? `SPOTTED ${spotted}` : `SPOTTED ${spotted} / ${total}`}
      </p>
      {total !== null && (
        <div
          className={styles.track}
          role="progressbar"
          aria-label="Birds spotted"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={spotted}
        >
          <div className={styles.bar} style={{ width: `${percent}%` }} />
        </div>
      )}
    </Link>
  )
}
