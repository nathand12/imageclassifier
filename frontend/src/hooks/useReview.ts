// One tab of the review page: its birds in a fixed order, and the one on screen. Choosing another
// bird changes nothing. An answer takes the bird out of this tab, on every photo of its group, and
// goes on with the next one; it is saved in the background, one request at a time. A bird whose
// answer did not save comes back to its place.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, errorMessage, isAbortError } from '../api/http'
import { listReviewBirds, reviewDetection } from '../api/photos'
import type { ReviewAction, ReviewItem, ReviewList, ReviewStatus } from '../types/api'

export type Answer =
  | { kind: 'yes' }
  | { kind: 'no' }
  | { kind: 'pick'; speciesId: string; name: string }
  | { kind: 'unsure' }
  | { kind: 'blurry' }
  | { kind: 'reject' }
  | { kind: 'discard' }

type State = {
  status: 'loading' | 'error' | 'ready'
  items: ReviewItem[] // as they were loaded, the answered ones too
  total: number // on the server, when it was asked
  answered: number[] // detection ids, for undo: the last one last
  currentId: number | null
  message: string | null // why an answer did not save
  missing: boolean // the photo to start with has no bird in this list
}

const START: State = {
  status: 'loading',
  items: [],
  total: 0,
  answered: [],
  currentId: null,
  message: null,
  missing: false,
}

const ACTIONS: Record<Answer['kind'], ReviewAction> = {
  yes: 'confirm',
  no: 'no',
  pick: 'correct',
  unsure: 'not_sure',
  blurry: 'blurry',
  reject: 'reject',
  discard: 'discard',
}

const idOf = (item: ReviewItem) => item.detection.id
const photosOf = (item: ReviewItem) => item.photo_ids ?? [item.detection.photo_id]
// The name the page asks about.
const shownOf = ({ detection }: ReviewItem) =>
  detection.confirmed_species ?? detection.species_id ?? undefined

const DISCARDED_BY: Partial<Record<ReviewStatus, ReviewAction>> = {
  REJECTED: 'reject',
  TOO_BLURRY: 'blurry',
}

// The answers of this session, for undo: what each tab took out, the last one last. It lives longer
// than the page, so undo still works after a look at another tab or page.
export type ReviewHistory = Map<ReviewList, Pick<State, 'items' | 'answered'>>

// What puts a bird back in the list it came from.
function undoOf(list: ReviewList, item: ReviewItem): [ReviewAction, string | undefined] {
  switch (list) {
    case 'reviewed':
      return ['correct', shownOf(item)]
    case 'wrong_guess':
      return ['no', item.detection.wrong_species ?? shownOf(item)]
    case 'not_sure':
      return ['not_sure', undefined]
    case 'discarded':
      return [DISCARDED_BY[item.detection.review_status] ?? 'discard', undefined]
    default:
      return ['undo', undefined]
  }
}

// The answers on their way, in order. Outside the hook: a review that is opened again right after
// it was left must not ask for the list before the last answer is saved.
let saving = Promise.resolve()

export type Review = {
  status: 'loading' | 'error' | 'ready'
  queue: ReviewItem[] // not answered yet
  index: number // of the current one, -1 when nothing is left
  current: ReviewItem | null
  done: number // answered since the tab was opened
  message: string | null
  missing: boolean
  answer: (answer: Answer) => void
  undo: () => void // the last answer
  goTo: (detectionId: number) => void
  retry: () => void
}

type Options = {
  list: ReviewList
  photoId: number | null // start with this photo
  day: string | null // only photos identified on this day
  history: ReviewHistory
}

export function useReview({ list, photoId, day, history }: Options, onSaved: () => void): Review {
  const [state, setState] = useState<State>(() => ({ ...START, ...history.get(list) }))
  const [attempt, setAttempt] = useState(0)
  const [first] = useState(photoId) // later changes of the address do not move to another bird
  const unsaved = useRef(0)

  useEffect(() => {
    const controller = new AbortController()
    saving
      .then(() => listReviewBirds(list, day, controller.signal))
      .then(({ items, total }) => {
        const wanted = attempt === 0 ? first : null
        const start = items.find((item) => wanted !== null && photosOf(item).includes(wanted))
        const currentId = (start ?? items[0])?.detection.id ?? null
        const missing = wanted !== null && !start
        // The birds answered so far stay, so that undo still reaches them.
        setState((s) => {
          const loaded = new Set(items.map(idOf))
          const answered = s.answered.filter((id) => !loaded.has(id))
          const kept = s.items.filter((item) => answered.includes(idOf(item)))
          return {
            ...START,
            status: 'ready',
            items: [...kept, ...items],
            answered,
            total: total + answered.length,
            currentId,
            missing,
          }
        })
      })
      .catch((error) => {
        if (!isAbortError(error)) setState((s) => ({ ...s, status: 'error' }))
      })
    return () => controller.abort()
  }, [attempt, first, list, day])

  const queue = useMemo(() => {
    const answered = new Set(state.answered)
    return state.items.filter((item) => !answered.has(idOf(item)))
  }, [state.items, state.answered])
  const index = queue.findIndex((item) => idOf(item) === state.currentId)
  const current = queue[index] ?? null

  // Everything that was loaded is answered, but the server had more.
  const answered = state.answered.length
  if (state.status === 'ready' && queue.length === 0 && state.total > answered) {
    setState((s) => ({ ...s, status: 'loading' }))
    setAttempt((n) => n + 1)
  }

  useEffect(() => {
    const items = state.items.filter((item) => state.answered.includes(idOf(item)))
    history.set(list, { items, answered: state.answered })
  }, [history, list, state.items, state.answered])

  const save = useCallback(
    (
      item: ReviewItem,
      action: ReviewAction,
      species: string | undefined,
      failed: (e: unknown) => void,
    ) => {
      const also = item.detection_ids?.filter((id) => id !== idOf(item))
      unsaved.current++
      saving = saving
        .then(() => reviewDetection(idOf(item), action, species, also))
        .then(() => {}, failed)
        .then(() => {
          if (--unsaved.current === 0) onSaved()
        })
    },
    [onSaved],
  )

  const answer = useCallback(
    (given: Answer) => {
      if (!current) return
      const id = idOf(current)
      const next = queue[index + 1] ?? queue.find((item) => item !== current)
      setState((s) => ({
        ...s,
        message: null,
        answered: [...s.answered, id],
        currentId: next ? idOf(next) : null,
      }))
      // A yes or no is about the name that was shown: a new area may have changed the order of the guesses.
      const shown = given.kind === 'yes' || given.kind === 'no' ? shownOf(current) : undefined
      const species = given.kind === 'pick' ? given.speciesId : shown
      save(current, ACTIONS[given.kind], species, (error) => {
        if (error instanceof ApiError && error.status === 404) return // the photo was deleted
        setState((s) => ({
          ...s,
          answered: s.answered.filter((each) => each !== id),
          currentId: id,
          message: `That didn't save. ${errorMessage(error, 'Try again.')}`,
        }))
      })
    },
    [current, queue, index, save],
  )

  const undo = useCallback(() => {
    const id = state.answered.at(-1)
    const item = state.items.find((each) => idOf(each) === id)
    if (!item || id === undefined) return
    setState((s) => ({
      ...s,
      message: null,
      answered: s.answered.filter((each) => each !== id),
      currentId: id,
    }))
    const [action, species] = undoOf(list, item)
    save(item, action, species, (error) =>
      setState((s) => ({ ...s, message: errorMessage(error, "The undo didn't save.") })),
    )
  }, [state.answered, state.items, list, save])

  const goTo = useCallback((id: number) => setState((s) => ({ ...s, currentId: id })), [])
  const retry = useCallback(() => {
    setState((s) => ({ ...s, status: 'loading' }))
    setAttempt((n) => n + 1)
  }, [])

  const { status, message, missing } = state
  return {
    status,
    queue,
    index,
    current,
    done: answered,
    message,
    missing,
    answer,
    undo,
    goTo,
    retry,
  }
}
