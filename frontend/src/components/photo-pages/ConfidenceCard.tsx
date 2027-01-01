import type { DetectionView } from '../../types/view'
import { PillButton } from '../ui/PillButton'
import { TintedCard } from '../ui/TintedCard'
import styles from './ConfidenceCard.module.css'

type Props = {
  failed: boolean // the model did not answer for this photo
  pending: boolean // the model is still working on it
  bird: DetectionView | null // the selected bird; null when the photo has none
  retrying: boolean // "Try again" is running
  onRetry: () => void
}

// The words and sentence for each state. Confidence is always words, never color alone.
function describe(failed: boolean, pending: boolean, bird: DetectionView | null): [string, string] {
  if (pending) return ['Identifying…', 'This page fills in as soon as the birds are named.']
  if (failed) return ["Didn't finish", "The identifier didn't answer. Your photo is saved."]
  if (!bird) return ['No bird found', 'No bird was found in this photo.']
  if (bird.reviewStatus === 'REJECTED') return ['Not a bird', 'You said this is not a bird.']
  if (bird.reviewStatus === 'TOO_BLURRY') {
    return ['Too blurry', 'You said nobody can tell which bird this is. It is not counted.']
  }
  if (bird.reviewStatus === 'UNRELIABLE') {
    return ['Discarded', 'You said this bird is impossible to identify. It is not counted.']
  }
  if (bird.fromGroup) {
    return ['Same bird', 'The model was not sure here. The name comes from another photo of it.']
  }
  if (bird.needsReview) return [bird.stateWord, 'The model is not sure. Compare the other guesses.']
  if (bird.reviewStatus === 'UNREVIEWED') {
    return [bird.stateWord, 'The model is sure, so this bird is in your sightings.']
  }
  return [bird.stateWord, 'The model was sure about this one.']
}

// The dark card that says how sure the model is. For a failed photo it offers "Try again".
export function ConfidenceCard({ failed, pending, bird, retrying, onRetry }: Props) {
  const [word, sentence] = describe(failed, pending, bird)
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
