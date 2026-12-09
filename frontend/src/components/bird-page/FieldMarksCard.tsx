import type { BirdView } from '../../types/view'
import { HandwrittenText } from '../ui/HandwrittenText'
import { ClampedText } from './ClampedText'
import { PaperCard } from './PaperCard'
import styles from './FieldMarksCard.module.css'

type Props = { fieldMarks: BirdView['fieldMarks']; plumage: BirdView['plumage'] }

// "how to ID it": field marks as a list, then one paragraph per plumage.
export function FieldMarksCard({ fieldMarks, plumage }: Props) {
  if (fieldMarks.length === 0 && plumage.length === 0) return null
  return (
    <PaperCard heading="how to ID it">
      {fieldMarks.length > 0 && (
        <ul className={styles.list}>
          {fieldMarks.map((mark) => (
            <li key={mark}>
              <HandwrittenText>{mark}</HandwrittenText>
            </li>
          ))}
        </ul>
      )}
      {plumage.map((row) => (
        <div key={row.label}>
          <h3 className={styles.plumage}>{row.label}</h3>
          <ClampedText text={row.text} />
        </div>
      ))}
    </PaperCard>
  )
}
