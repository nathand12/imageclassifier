// One page of a bird search. Runs again when any part of the search changes, and throws away
// answers that belong to an older search.

import { useCallback, useEffect, useState } from 'react'
import { isAbortError } from '../api/http'
import { searchBirds, type BirdSearch } from '../api/birds'
import type { BirdSummary } from '../types/api'

type Answer = {
  key: string // which search it belongs to
  status: 'error' | 'ready'
  items: BirdSummary[]
  total: number
}

export type BirdSearchResult = {
  status: 'loading' | 'error' | 'ready'
  items: BirdSummary[] // empty while loading
  total: number // the last known total while loading, so a page count does not jump
  retry: () => void
}

export function useBirdSearch(search: BirdSearch = {}): BirdSearchResult {
  const key = JSON.stringify(search)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    searchBirds(JSON.parse(key) as BirdSearch, controller.signal)
      .then((page) => setAnswer({ key, status: 'ready', items: page.items, total: page.total }))
      .catch((error) => {
        if (!isAbortError(error)) setAnswer({ key, status: 'error', items: [], total: 0 })
      })
    return () => controller.abort()
  }, [key, attempt])

  const retry = useCallback(() => {
    setAnswer(null)
    setAttempt((n) => n + 1)
  }, [])

  const current = answer?.key === key ? answer : null
  return {
    status: current?.status ?? 'loading',
    items: current?.items ?? [],
    total: answer?.total ?? 0,
    retry,
  }
}
