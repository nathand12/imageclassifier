import type { BirdView } from '../../types/view'
import { FixedCard } from '../ui/FixedCard'
import { HandwrittenText } from '../ui/HandwrittenText'
import styles from './FactList.module.css'
import { Text } from './Text'

type Props = { fieldMarks: BirdView['fieldMarks']; plumage: BirdView['plumage'] }

// Field marks as a list, then one paragraph per plumage.
export function FieldMarksCard({ fieldMarks, plumage }: Props) {
  const known = fieldMarks.length > 0 || plumage.length > 0
  return (
    <FixedCard label="HOW TO ID IT" area="marks" empty={known ? '' : 'No field marks yet.'}>
      {fieldMarks.length > 0 && (
        <ul className={styles.bullets}>
          {fieldMarks.map((mark) => (
            <li key={mark}>
              <HandwrittenText>{mark}</HandwrittenText>
            </li>
          ))}
        </ul>
      )}
      {plumage.map((row) => (
        <Text key={row.label} heading={row.label}>
          {row.text}
        </Text>
      ))}
    </FixedCard>
  )
}
