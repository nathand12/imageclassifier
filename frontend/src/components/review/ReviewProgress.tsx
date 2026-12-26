import { PillButton } from '../ui/PillButton'
import styles from './Review.module.css'

type Props = {
  round: 'first' | 'fix'
  left: number // in this round
  doubts: number
  done: number
  canUndo: boolean
  onUndo: () => void
  onFix: (fixing: boolean) => void // to round two and back
}

const TASKS = {
  first: 'Is the first guess right?',
  fix: 'You said no to these. Pick the right bird.',
}

// What to do, how far it is, and the way to the birds that were set aside.
export function ReviewProgress({ round, left, doubts, done, canUndo, onUndo, onFix }: Props) {
  const open = round === 'fix' ? left : left + doubts
  const percent = Math.round((done / Math.max(1, done + open)) * 100)
  return (
    <div className={styles.progress}>
      <p className={styles.task}>{open > 0 && TASKS[round]}</p>
      <div
        className={styles.track}
        role="progressbar"
        aria-label="Birds reviewed"
        aria-valuemin={0}
        aria-valuemax={done + open}
        aria-valuenow={done}
      >
        <div className={styles.bar} style={{ width: `${percent}%` }} />
      </div>
      <span className={`${styles.task} ${styles.count}`}>{done} done</span>
      {round === 'first' && doubts > 0 && left > 0 && (
        <PillButton onClick={() => onFix(true)}>{`Name the ${doubts} you said no to`}</PillButton>
      )}
      <PillButton onClick={onUndo} disabled={!canUndo}>
        Undo
      </PillButton>
    </div>
  )
}
