import type { PhotoCounts, PhotoShow } from '../../types/api'
import { PillButton } from '../ui/PillButton'
import styles from './PhotoFilterPills.module.css'

type Props = {
  show: PhotoShow
  counts: PhotoCounts | null // null until they are known
  onChange: (show: PhotoShow) => void
}

const CHOICES: { value: PhotoShow; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'review', label: 'Needs review' },
  { value: 'spotted', label: 'Spotted' },
  { value: 'nobird', label: 'No bird' },
]

// Four toggle pills in the style of the habitat pills. The selected one is slate.
export function PhotoFilterPills({ show, counts, onChange }: Props) {
  return (
    <ul className={styles.list} aria-label="Show">
      {CHOICES.map((choice) => (
        <li key={choice.value}>
          <PillButton
            tone="slate"
            selected={show === choice.value}
            onClick={() => onChange(choice.value)}
          >
            {choice.label}
            {counts && <span className={styles.count}>{counts[choice.value]}</span>}
          </PillButton>
        </li>
      ))}
    </ul>
  )
}
