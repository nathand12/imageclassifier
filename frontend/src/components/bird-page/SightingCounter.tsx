import type { Sightings } from '../../types/view'
import { BadgeButton } from '../ui/BadgeButton'
import { CounterPill } from '../ui/CounterPill'
import { MessagePill } from '../ui/MessagePill'
import styles from './SightingCounter.module.css'

type Props = {
  birdId: string
  sightings: Sightings
  onAdd: (birdId: string) => void
  onRemove: (birdId: string) => void
  error: string | null
}

// "I SPOTTED IT." and the − / "seen 3×" / + pill. Always shown.
export function SightingCounter({ birdId, sightings, onAdd, onRemove, error }: Props) {
  const sighting = sightings[birdId]
  const count = sighting?.count ?? 0
  const manualCount = sighting?.manualCount ?? 0 // − only removes sightings made with +

  return (
    <div className={styles.wrap}>
      <div className={styles.row}>
        <BadgeButton onClick={() => onAdd(birdId)}>I SPOTTED IT.</BadgeButton>
        <CounterPill
          text={count > 0 ? `seen ${count}×` : 'not yet'}
          onPlus={() => onAdd(birdId)}
          onMinus={() => onRemove(birdId)}
          minusDisabled={manualCount === 0}
        />
      </div>
      {error && <MessagePill>{error}</MessagePill>}
    </div>
  )
}
