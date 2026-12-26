// The review: one unsure bird after the other. An answer moves on at once and is saved in the
// background, one request at a time; a bird whose answer did not save comes back.
//
// Round one asks "is it this bird?". A "no" costs one click: the bird is set aside, and round two
// asks for the right name of all of those.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, errorMessage, isAbortError } from '../api/http'
import { listWaitingBirds, reviewDetection } from '../api/photos'
import { loadDoubts, saveDoubts } from '../lib/storage'
import type { ReviewAction, ReviewItem } from '../types/api'

export type Answer =
  | { kind: 'yes' }
  | { kind: 'no' }
  | { kind: 'pick'; speciesId: string; name: string }
  | { kind: 'reject' }
  | { kind: 'skip' }

type Step = { item: ReviewItem; kind: Answer['kind']; doubted: boolean }

type State = {
  status: 'loading' | 'error' | 'ready'
  items: ReviewItem[] // not answered yet, in the order they are shown
  total: number // on the server, when it was asked
  doubts: number[] // detection ids with a "no"
  fixing: boolean // the user went to round two before the end of round one
  done: number // answered since the page was opened
  steps: Step[] // for undo, the last one last
  message: string | null // why an answer did not save
}

const START: State = {
  status: 'loading',
  items: [],
  total: 0,
  doubts: [],
  fixing: false,
  done: 0,
  steps: [],
  message: null,
}

const ACTIONS: Partial<Record<Answer['kind'], ReviewAction>> = {
  yes: 'confirm',
  pick: 'correct',
  reject: 'reject',
}

const idOf = (item: ReviewItem) => item.detection.id
const without = (items: ReviewItem[], id: number) => items.filter((item) => idOf(item) !== id)

export type Review = {
  status: 'loading' | 'error' | 'ready'
  round: 'first' | 'fix'
  current: ReviewItem | null // null: nothing is left
  next: ReviewItem[] // the ones after it, to load their pictures early
  left: number // in this round
  doubts: number // set aside with "no"
  done: number
  canUndo: boolean
  message: string | null
  answer: (answer: Answer) => void
  undo: () => void
  setFixing: (fixing: boolean) => void
  retry: () => void
}

export function useReview(onSaved: () => void): Review {
  const [state, setState] = useState<State>(() => ({ ...START, doubts: loadDoubts() }))
  const [attempt, setAttempt] = useState(0)
  const saving = useRef(Promise.resolve()) // the answers on their way, in order
  const unsaved = useRef(0)

  useEffect(() => {
    const controller = new AbortController()
    saving.current
      .then(() => listWaitingBirds(controller.signal))
      .then(({ items, total }) => setState((s) => ({ ...s, status: 'ready', items, total })))
      .catch((error) => {
        if (!isAbortError(error)) setState((s) => ({ ...s, status: 'error' }))
      })
    return () => controller.abort()
  }, [attempt])

  useEffect(() => saveDoubts(state.doubts), [state.doubts])

  const { firsts, fixes } = useMemo(() => {
    const doubted = new Set(state.doubts)
    return {
      firsts: state.items.filter((item) => !doubted.has(idOf(item))),
      fixes: state.items.filter((item) => doubted.has(idOf(item))),
    }
  }, [state.items, state.doubts])
  const round = (state.fixing || firsts.length === 0) && fixes.length > 0 ? 'fix' : 'first'
  const queue = round === 'fix' ? fixes : firsts
  const current = queue[0] ?? null

  // Everything that was loaded is answered, but the server had more.
  const more = state.status === 'ready' && !state.items.length && state.total > state.done
  if (more) {
    setState((s) => ({ ...s, status: 'loading', done: 0, steps: [] }))
    setAttempt((n) => n + 1)
  }

  const save = useCallback(
    (
      id: number,
      action: ReviewAction,
      species: string | undefined,
      failed: (e: unknown) => void,
    ) => {
      unsaved.current++
      saving.current = saving.current
        .then(() => reviewDetection(id, action, species))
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
      const doubted = round === 'fix'
      const step: Step = { item: current, kind: given.kind, doubted }
      const action = ACTIONS[given.kind]
      setState((s) => {
        const rest = without(s.items, id)
        const next = { ...s, message: null, steps: [...s.steps, step] }
        if (given.kind === 'skip') return { ...next, items: [...rest, current] }
        if (given.kind === 'no') return { ...next, doubts: [...s.doubts, id] }
        return { ...next, items: rest, doubts: s.doubts.filter((d) => d !== id), done: s.done + 1 }
      })
      if (!action) return
      save(id, action, given.kind === 'pick' ? given.speciesId : undefined, (error) => {
        const gone = error instanceof ApiError && error.status === 404 // the photo was deleted
        setState((s) => {
          const steps = s.steps.filter((each) => each !== step)
          if (gone) return { ...s, steps }
          return {
            ...s,
            steps,
            items: [current, ...without(s.items, id)],
            doubts: doubted && !s.doubts.includes(id) ? [...s.doubts, id] : s.doubts,
            done: Math.max(0, s.done - (s.steps.includes(step) ? 1 : 0)),
            message: `That didn't save. ${errorMessage(error, 'Try again.')}`,
          }
        })
      })
    },
    [current, round, save],
  )

  const undo = useCallback(() => {
    const step = state.steps.at(-1)
    if (!step) return
    const id = idOf(step.item)
    const saved = ACTIONS[step.kind] !== undefined
    setState((s) => ({
      ...s,
      message: null,
      steps: s.steps.slice(0, -1),
      items: [step.item, ...without(s.items, id)],
      doubts: [...s.doubts.filter((d) => d !== id), ...(step.doubted ? [id] : [])],
      fixing: step.doubted,
      done: s.done - (saved ? 1 : 0),
    }))
    if (saved) {
      save(id, 'undo', undefined, (error) =>
        setState((s) => ({ ...s, message: errorMessage(error, "The undo didn't save.") })),
      )
    }
  }, [state.steps, save])

  const setFixing = useCallback((fixing: boolean) => setState((s) => ({ ...s, fixing })), [])
  const retry = useCallback(() => {
    setState((s) => ({ ...s, status: 'loading' }))
    setAttempt((n) => n + 1)
  }, [])

  return {
    status: state.status,
    round,
    current,
    next: queue.slice(1, 4),
    left: queue.length,
    doubts: fixes.length,
    done: state.done,
    canUndo: state.steps.length > 0,
    message: state.message,
    answer,
    undo,
    setFixing,
    retry,
  }
}
