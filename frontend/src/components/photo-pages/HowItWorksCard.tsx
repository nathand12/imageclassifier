import { Pill } from '../ui/Pill'
import { TintedCard } from '../ui/TintedCard'
import styles from './HowItWorksCard.module.css'

const STEPS = ['1 Find every bird', '2 Name each one', '3 You confirm']

// Three short steps, each in a white pill on a neutral card.
export function HowItWorksCard() {
  return (
    <TintedCard shade="cool" label="HOW IT WORKS">
      <ol className={styles.list}>
        {STEPS.map((step) => (
          <li key={step}>
            <Pill>{step}</Pill>
          </li>
        ))}
      </ol>
    </TintedCard>
  )
}
