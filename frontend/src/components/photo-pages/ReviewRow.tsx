import { useState } from 'react'
import type { DetectionView } from '../../types/view'
import { BadgeButton } from '../ui/BadgeButton'
import { TextButton } from '../ui/TextButton'
import { CheckIcon } from '../ui/icons'
import { BirdPicker } from './BirdPicker'
import styles from './ReviewRow.module.css'

type Props = {
  bird: DetectionView // the selected bird
  saving: boolean // a review request is running: every button is off
  onConfirm: () => void
  onPick: (speciesId: string, name: string) => void // "Pick another" chose a bird
  onReject: () => void
  onBlurry: () => void
  onUndo: () => void
}

// What the badge says for each review state (nothing reviewed yet: the call to action).
function badgeText(bird: DetectionView, counted: boolean) {
  if (counted || bird.reviewStatus === 'CONFIRMED') {
    return (
      <span className={styles.badgeText}>
        <CheckIcon />
        SPOTTED.
      </span>
    )
  }
  if (bird.reviewStatus === 'CORRECTED') return 'CHANGED.'
  if (bird.reviewStatus === 'REJECTED') return 'NOT A BIRD.'
  if (bird.reviewStatus === 'TOO_BLURRY') return 'TOO BLURRY.'
  if (bird.reviewStatus === 'UNRELIABLE') return 'DISCARDED.'
  return 'I SPOTTED IT.'
}

// The row under the photo: confirm, pick another bird, or say it is not a bird or
// too blurry to tell.
// Once reviewed, the badge shows the result and "Undo" appears.
export function ReviewRow({ bird, saving, onConfirm, onPick, onReject, onBlurry, onUndo }: Props) {
  const [picking, setPicking] = useState(false)
  const reviewed = bird.reviewStatus !== 'UNREVIEWED'
  // A sure bird is in the sightings already: there is nothing to confirm.
  const counted = !reviewed && !bird.needsReview && bird.speciesId !== null

  return (
    <div className={styles.wrap}>
      <div className={styles.row}>
        <BadgeButton
          onClick={onConfirm}
          busy={saving}
          disabled={reviewed || counted || bird.speciesId === null}
        >
          {badgeText(bird, counted)}
        </BadgeButton>
        <div className={styles.choices}>
          <button
            type="button"
            className={styles.choice}
            aria-expanded={picking}
            disabled={saving}
            onClick={() => setPicking(!picking)}
          >
            Pick another
          </button>
          <button
            type="button"
            className={styles.choice}
            disabled={saving || bird.reviewStatus === 'REJECTED'}
            onClick={onReject}
          >
            Not a bird
          </button>
          <button
            type="button"
            className={styles.choice}
            disabled={saving || bird.reviewStatus === 'TOO_BLURRY'}
            onClick={onBlurry}
          >
            Too blurry
          </button>
        </div>
        {reviewed && (
          <TextButton onClick={onUndo} disabled={saving}>
            Undo
          </TextButton>
        )}
      </div>
      {picking && (
        <BirdPicker
          disabled={saving}
          onPick={(speciesId, name) => {
            setPicking(false)
            onPick(speciesId, name)
          }}
        />
      )}
    </div>
  )
}
