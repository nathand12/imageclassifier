import type { GuessView } from '../../types/view'
import styles from './OtherGuessesCard.module.css'

type Props = {
  guesses: GuessView[] // all of the model's guesses, best first; the best one is skipped here
  saving: boolean
  onChoose: (speciesId: string, name: string) => void // corrects the bird to this guess
}

// Guesses two to five, each with a thin bar and its percent. Choosing one corrects the bird.
export function OtherGuessesCard({ guesses, saving, onChoose }: Props) {
  const others = guesses.slice(1)
  if (others.length === 0) return null

  return (
    <section className={styles.card}>
      <h2 className={styles.heading}>other guesses</h2>
      <ul className={styles.list}>
        {others.map((guess) => {
          const speciesId = guess.speciesId
          const cells = (
            <>
              <span>
                {guess.name}
                {guess.unusual && <span className={styles.unusual}>unusual here</span>}
              </span>
              <span className={styles.bar} aria-hidden="true">
                <span className={styles.fill} style={{ width: `${guess.percent}%` }} />
              </span>
              {/* A tiny chance rounds to 0, which would read as "impossible". */}
              <span className={styles.percent}>
                {guess.percent < 1 ? '<1%' : `${guess.percent}%`}
              </span>
            </>
          )
          return (
            <li key={guess.label}>
              {speciesId === null ? (
                // The species list does not know this bird, so it cannot be chosen.
                <div className={styles.row}>{cells}</div>
              ) : (
                <button
                  type="button"
                  className={styles.row}
                  disabled={saving}
                  onClick={() => onChoose(speciesId, guess.name)}
                >
                  {cells}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
