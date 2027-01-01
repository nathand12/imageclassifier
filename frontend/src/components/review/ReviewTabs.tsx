import { useNavigate } from 'react-router'
import type { ReviewCounts, ReviewList } from '../../types/api'
import { PillButton } from '../ui/PillButton'
import { LIST_NAMES, LISTS } from './lists'
import styles from './ReviewTabs.module.css'

type Props = {
  list: ReviewList // the open one
  counts: ReviewCounts | null
}

// The birds nobody has looked at, and one tab for each answer. All of them work the same way.
export function ReviewTabs({ list, counts }: Props) {
  const navigate = useNavigate()
  return (
    <ul className={styles.list} aria-label="Birds">
      {LISTS.map((each) => (
        <li key={each}>
          <PillButton
            tone="slate"
            selected={each === list}
            onClick={() => void navigate(each === 'to_review' ? '/review' : `/review?list=${each}`)}
          >
            {`${LIST_NAMES[each]} `}
            {counts && <span className={styles.count}>{counts[each]}</span>}
          </PillButton>
        </li>
      ))}
    </ul>
  )
}
