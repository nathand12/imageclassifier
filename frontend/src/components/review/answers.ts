import type { Answer } from '../../hooks/useReview'
import type { ReviewList } from '../../types/api'
import type { DetectionView, GuessView } from '../../types/view'

type Kind = Exclude<Answer['kind'], 'pick'>

// The answers that a tab stands for. Giving up on a bird is for a second look, so the birds to
// review do not offer it.
const LEFT_OUT: Record<ReviewList, Kind[]> = {
  to_review: ['discard'],
  reviewed: ['yes'],
  wrong_guess: ['no'],
  not_sure: ['unsure'],
  discarded: ['discard', 'blurry', 'reject'],
  automatic: [],
}
const ALL: Kind[] = ['no', 'yes', 'reject', 'blurry', 'unsure', 'discard']
const OFFERED = new Map<ReviewList, Kind[]>()

// What a tab offers: everything but the answers its birds already have.
export function answersFor(list: ReviewList): Kind[] {
  let offered = OFFERED.get(list)
  if (!offered) {
    offered = ALL.filter((kind) => !LEFT_OUT[list].includes(kind))
    OFFERED.set(list, offered) // the same array every time, for the effects that depend on it
  }
  return offered
}

// The name to ask about first: the user's own, else the best guess. Then the other guesses.
export function guessesOf(bird: DetectionView): GuessView[] {
  const { guesses, speciesId, name, scientificName } = bird
  const asked = guesses.find((guess) => guess.speciesId === speciesId) ?? {
    label: speciesId ?? name,
    name,
    scientificName,
    speciesId,
    percent: 0,
    unusual: false,
    photo: null,
  }
  return [asked, ...guesses.filter((guess) => guess !== asked)]
}
