import { useState } from 'react'
import type { Answer } from '../../hooks/useReview'
import type { DetectionView, GuessView } from '../../types/view'
import { BirdPicker } from '../photo-pages/BirdPicker'
import { PillButton } from '../ui/PillButton'
import styles from './AnswerPanel.module.css'

type Props = {
  bird: DetectionView
  fixing: boolean // round two: the first guess was wrong, so there is no yes or no
  onChoose: (index: number) => void // one of the guesses, 0 is the first
  onAnswer: (answer: Answer) => void
}

// The model's guesses with a photo from the guide to compare with. One click answers.
export function AnswerPanel({ bird, fixing, onChoose, onAnswer }: Props) {
  const [searching, setSearching] = useState(false)
  const [first, ...others] = bird.guesses
  const listed = fixing ? bird.guesses : others

  return (
    <section className={styles.panel} aria-label="Your answer">
      {!fixing && first && (
        <>
          <div className={styles.first}>
            <GuidePhoto guess={first} large />
            <h2 className={styles.name}>{first.name}?</h2>
            <span className={styles.sure}>{percentOf(first)} sure</span>
          </div>
          <div className={styles.answers}>
            <button type="button" className={styles.no} onClick={() => onAnswer({ kind: 'no' })}>
              No <kbd>←</kbd>
            </button>
            <button
              type="button"
              className={styles.yes}
              disabled={first.speciesId === null}
              onClick={() => onChoose(0)}
            >
              Yes <kbd>→</kbd>
            </button>
          </div>
        </>
      )}
      {listed.length > 0 && (
        <>
          <h2 className={styles.heading}>
            {fixing ? 'Which bird is it?' : 'Or is it one of these?'}
          </h2>
          <ul className={styles.guesses}>
            {listed.map((guess, i) => {
              const index = fixing ? i : i + 1
              return (
                <li key={guess.label}>
                  <button
                    type="button"
                    className={styles.guess}
                    disabled={guess.speciesId === null}
                    onClick={() => onChoose(index)}
                  >
                    <GuidePhoto guess={guess} />
                    <span className={styles.guessName}>{guess.name}</span>
                    <span>{percentOf(guess)}</span>
                    <kbd>{index + 1}</kbd>
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
      <div className={styles.more}>
        <PillButton selected={searching} onClick={() => setSearching(!searching)}>
          Another bird
        </PillButton>
        <PillButton onClick={() => onAnswer({ kind: 'reject' })}>Not a bird</PillButton>
        <PillButton onClick={() => onAnswer({ kind: 'skip' })}>Skip</PillButton>
      </div>
      {searching && (
        <BirdPicker
          disabled={false}
          onPick={(speciesId, name) => {
            setSearching(false)
            onAnswer({ kind: 'pick', speciesId, name })
          }}
        />
      )}
    </section>
  )
}

// A tiny chance rounds to 0, which would read as "impossible".
const percentOf = (guess: GuessView) => (guess.percent < 1 ? '<1%' : `${guess.percent}%`)

function GuidePhoto({ guess, large = false }: { guess: GuessView; large?: boolean }) {
  const { photo } = guess
  return (
    <span className={large ? styles.large : styles.small}>
      {photo && (
        <img
          key={photo.url}
          src={large ? (photo.largeUrl ?? photo.url) : photo.url}
          alt=""
          title={photo.credit ?? undefined}
        />
      )}
      {large && photo?.credit && <span className={styles.credit}>{photo.credit}</span>}
    </span>
  )
}
