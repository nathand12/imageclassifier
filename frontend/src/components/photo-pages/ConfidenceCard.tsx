import type { DetectionView } from '../../types/view'
import { PillButton } from '../ui/PillButton'
import { TintedCard } from '../ui/TintedCard'
import styles from './ConfidenceCard.module.css'

type Props = {
  failed: boolean // the model did not answer for this photo
  bird: DetectionView | null // the selected bird; null when the photo has none
  retrying: boolean // "Try again" is running
  onRetry: () => void
}

// The words and sentence for each state. Confidence is always words, never color alone.
function describe(failed: boolean, bird: DetectionView | null): [string, string] {
  if (failed) return ["Didn't finish", "The identifier didn't answer. Your photo is saved."]
  if (!bird) return ['No bird found', 'No bird was found in this photo.']
  if (bird.reviewStatus === 'REJECTED') return ['Not a bird', 'You said this is not a bird.']
  if (bird.needsReview) return [bird.stateWord, 'The model is not sure. Compare the other guesses.']
  return [bird.stateWord, 'The model is sure about this one.']
}

// The dark card that says how sure the model is. For a failed photo it offers "Try again".
export function ConfidenceCard({ failed, bird, retrying, onRetry }: Props) {
  const [word, sentence] = describe(failed, bird)
  return (
    <TintedCard shade="deep">
      <h2 className={styles.word}>{word}</h2>
      <p className={styles.sentence}>{sentence}</p>
      {failed && (
        <div className={styles.retry}>
          <PillButton onClick={onRetry} disabled={retrying}>
            {retrying ? 'Trying…' : 'Try again'}
          </PillButton>
        </div>
      )}
    </TintedCard>
  )
}
