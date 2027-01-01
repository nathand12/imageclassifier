// Every bird of the guide, or every bird that lives in the given states ("ME,NH"), by name.
// The server gives at most 200 at a time, so the parts after the first load side by side.

import { useCallback, useEffect, useState } from 'react'
import { searchBirds } from '../api/birds'
import { isAbortError } from '../api/http'
import type { BirdSummary } from '../types/api'

const PART = 200

type Answer = { states: string; birds: BirdSummary[] | null } // null: it failed

export type AllBirds = {
  status: 'loading' | 'error' | 'ready'
  birds: BirdSummary[]
  retry: () => void
}

async function loadAll(states: string, signal: AbortSignal): Promise<BirdSummary[]> {
  const part = (page: number) => searchBirds({ states, sort: 'name', limit: PART, page }, signal)
  const first = await part(1)
  const others = Math.max(0, Math.ceil(first.total / PART) - 1)
  const rest = await Promise.all(Array.from({ length: others }, (_, i) => part(i + 2)))
  return [first, ...rest].flatMap((page) => page.items)
}

export function useAllBirds(states: string): AllBirds {
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    loadAll(states, controller.signal)
      .then((birds) => setAnswer({ states, birds }))
      .catch((error) => {
        if (!isAbortError(error)) setAnswer({ states, birds: null })
      })
    return () => controller.abort()
  }, [states, attempt])

  const retry = useCallback(() => {
    setAnswer(null)
    setAttempt((n) => n + 1)
  }, [])

  const current = answer?.states === states ? answer : null
  return {
    status: !current ? 'loading' : current.birds ? 'ready' : 'error',
    birds: current?.birds ?? [],
    retry,
  }
}
