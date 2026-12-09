import { HandwrittenText } from '../ui/HandwrittenText'
import { PaperCard } from './PaperCard'
import styles from './LifeCard.module.css'

type Props = { life: string[] }

export function LifeCard({ life }: Props) {
  if (life.length === 0) return null
  return (
    <PaperCard heading="NESTING AND LIFE" bordered caps>
      <ul className={styles.list}>
        {life.map((line) => (
          <li key={line}>
            <HandwrittenText>{line}</HandwrittenText>
          </li>
        ))}
      </ul>
    </PaperCard>
  )
}
