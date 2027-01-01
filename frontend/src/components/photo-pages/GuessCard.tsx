import type { DetectionView } from '../../types/view'
import { HandwrittenText } from '../ui/HandwrittenText'
import { Pill } from '../ui/Pill'
import { TintedCard } from '../ui/TintedCard'
import styles from './GuessCard.module.css'

type Props = {
  bird: DetectionView // the selected bird
}

// Like the bird page's size card: the name and the confidence, each in a white pill.
export function GuessCard({ bird }: Props) {
  const chosen = bird.reviewStatus === 'CONFIRMED' || bird.reviewStatus === 'CORRECTED'
  return (
    <TintedCard shade="soft">
      <div className={styles.row}>
        <span className={styles.key}>
          {chosen ? 'YOUR CHOICE:' : bird.fromGroup ? 'SAME BIRD:' : 'BEST GUESS:'}
        </span>
        <Pill>{bird.name}</Pill>
      </div>
      {/* The model's percent can belong to a different bird then: leave it out. */}
      {bird.reviewStatus !== 'CORRECTED' && !bird.fromGroup && (
        <div className={styles.row}>
          <span className={styles.key}>CONFIDENCE:</span>
          <Pill>{bird.percent}%</Pill>
        </div>
      )}
      {bird.scientificName && (
        <HandwrittenText as="p" italic>
          {bird.scientificName}
        </HandwrittenText>
      )}
    </TintedCard>
  )
}
