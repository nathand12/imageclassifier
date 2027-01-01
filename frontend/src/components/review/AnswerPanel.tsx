import type { Answer } from '../../hooks/useReview'
import type { ReviewList, ReviewStatus } from '../../types/api'
import type { DetectionView, GuessView } from '../../types/view'
import { BirdPicker } from '../photo-pages/BirdPicker'
import { Key } from '../ui/Key'
import { TextLink } from '../ui/TextLink'
import { answersFor } from './answers'
import styles from './AnswerPanel.module.css'
import { GuidePhotoButton, GuidePhotos } from './GuidePhotos'

type Props = {
  bird: DetectionView
  list: ReviewList // the tab: it leaves out the answer its birds have
  guesses: GuessView[] // the name that is asked about, then the others
  onChoose: (index: number) => void // one of the guesses, 0 is the first
  onAnswer: (answer: Answer) => void
  searching: boolean // for another bird
  onSearching: (searching: boolean) => void
}

const LABELS = [
  { kind: 'reject', text: 'Not a bird', key: 'N' },
  { kind: 'blurry', text: 'Too blurry', key: 'B' },
  { kind: 'unsure', text: 'Not sure', key: '↓' },
  { kind: 'discard', text: 'Discard, impossible to tell', key: 'D' },
] as const

// Why a bird is under "Discarded".
const DISCARDED_AS: Partial<Record<ReviewStatus, string>> = {
  UNRELIABLE: 'You said: impossible to tell',
  TOO_BLURRY: 'You said: too blurry',
  REJECTED: 'You said: not a bird',
}

// The name with photos from the guide to compare with, and the other guesses. One click answers. An
// answer is about this bird, not about its photo, and moves it to the tab of that answer.
export function AnswerPanel(props: Props) {
  const { bird, list, guesses, onChoose, onAnswer, searching, onSearching } = props
  const [first, ...others] = guesses
  const offered = answersFor(list)
  const named = list === 'reviewed'
  const shown = bird.guesses.includes(first) // false: the user chose a name the model did not think of

  return (
    <section className={styles.panel} aria-label="Your answer">
      <div key={`name ${bird.id}`} className={styles.first}>
        <h2 className={styles.name}>{named ? first.name : `${first.name}?`}</h2>
        <span className={styles.sure}>
          {named
            ? 'Your answer'
            : (DISCARDED_AS[bird.reviewStatus] ?? (shown && `${percentOf(first)} sure`))}
          <TextLink to={`/photos/${bird.photoId}?bird=${bird.id}`}>Photo notes</TextLink>
        </span>
      </div>
      {first.speciesId && (
        <GuidePhotos key={`photos ${first.speciesId}`} guess={first} speciesId={first.speciesId} />
      )}
      <div className={styles.answers}>
        {offered.includes('no') && (
          <button type="button" className={styles.no} onClick={() => onAnswer({ kind: 'no' })}>
            No <Key name="←" large />
          </button>
        )}
        {offered.includes('yes') && (
          <button
            type="button"
            className={styles.yes}
            disabled={first.speciesId === null}
            onClick={() => onChoose(0)}
          >
            Yes <Key name="→" large />
          </button>
        )}
      </div>
      <div className={styles.asides}>
        {LABELS.filter(({ kind }) => offered.includes(kind)).map(({ kind, text, key }) => (
          <button
            key={kind}
            type="button"
            className={styles.small}
            onClick={() => onAnswer({ kind })}
          >
            {text} <Key name={key} />
          </button>
        ))}
      </div>
      <div className={styles.names}>
        <h2 className={styles.heading}>Or is it one of these?</h2>
        <button
          type="button"
          className={`${styles.small} ${searching ? styles.selected : ''}`}
          aria-expanded={searching}
          onClick={() => onSearching(!searching)}
        >
          Another bird
        </button>
      </div>
      {searching && (
        <BirdPicker
          disabled={false}
          onPick={(speciesId, name) => {
            onSearching(false)
            onAnswer({ kind: 'pick', speciesId, name })
          }}
        />
      )}
      {others.length > 0 && (
        <ul key={`guesses ${bird.id}`} className={styles.guesses}>
          {others.map((guess, i) => {
            const index = i + 1
            return (
              <li key={guess.label} className={styles.other}>
                <GuidePhotoButton guess={guess} />
                <button
                  type="button"
                  className={styles.guess}
                  disabled={guess.speciesId === null}
                  onClick={() => onChoose(index)}
                >
                  <span className={styles.guessName}>
                    {guess.name}
                    {guess.unusual && <span className={styles.unusual}>unusual here</span>}
                  </span>
                  <span>{percentOf(guess)}</span>
                  <Key name={String(index + 1)} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

// A tiny chance rounds to 0, which would read as "impossible".
const percentOf = (guess: GuessView) => (guess.percent < 1 ? '<1%' : `${guess.percent}%`)
