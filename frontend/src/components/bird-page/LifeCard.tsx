import { FixedCard } from '../ui/FixedCard'
import { HandwrittenText } from '../ui/HandwrittenText'
import styles from './FactList.module.css'

type Props = { life: string[] }

export function LifeCard({ life }: Props) {
  return (
    <FixedCard
      label="NESTING AND LIFE"
      area="life"
      empty={life.length > 0 ? '' : 'Nothing recorded yet.'}
    >
      <ul className={styles.lines}>
        {life.map((line) => (
          <li key={line}>
            <HandwrittenText>{line}</HandwrittenText>
          </li>
        ))}
      </ul>
    </FixedCard>
  )
}
