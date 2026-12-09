// A paged bird search. Starts again when q or habitat changes,
// and throws away answers that belong to an older search.

import { useCallback, useEffect, useRef, useState } from 'react'
import { isAbortError } from '../api/http'
import { searchBirds } from '../api/birds'
import type { BirdSummary } from '../types/api'

export type BirdSearchResult = {
  status: 'loading' | 'error' | 'ready'
  items: BirdSummary[]
  total: number
  hasMore: boolean
  loadingMore: boolean // true while "Load more" is running
  loadMore: () => void
  retry: () => void // repeats the request that failed
}

type SearchState = {
  key: string // which search these results belong to
  status: 'loading' | 'error' | 'ready'
  items: BirdSummary[]
  total: number
  nextCursor: string | null
  loadingMore: boolean
}

function emptyState(key: string): SearchState {
  return { key, status: 'loading', items: [], total: 0, nextCursor: null, loadingMore: false }
}

export function useBirdSearch(q: string, habitat: string | null, pageSize = 24): BirdSearchResult {
  const key = `${q}\u0000${habitat ?? ''}\u0000${pageSize}`
  const [state, setState] = useState<SearchState>(() => emptyState(key))
  const [attempt, setAttempt] = useState(0)
  const moreController = useRef<AbortController | null>(null)

  // A new search: start from an empty list (allowed during render, React re-runs it at once).
  if (state.key !== key) setState(emptyState(key))

  // First page.
  useEffect(() => {
    const controller = new AbortController()
    searchBirds({ q, habitat, limit: pageSize }, controller.signal)
      .then((page) =>
        setState((s) =>
          s.key !== key
            ? s
            : {
                ...s,
                status: 'ready',
                items: page.items,
                total: page.total,
                nextCursor: page.next_cursor,
              },
        ),
      )
      .catch((error) => {
        if (!isAbortError(error)) setState((s) => (s.key !== key ? s : { ...s, status: 'error' }))
      })
    return () => {
      controller.abort()
      moreController.current?.abort() // a "Load more" of the old search must not land
    }
  }, [key, attempt, q, habitat, pageSize])

  const loadMore = useCallback(() => {
    if (state.nextCursor === null || state.loadingMore) return
    const controller = new AbortController()
    moreController.current = controller
    setState((s) => ({ ...s, loadingMore: true, status: 'ready' }))
    searchBirds({ q, habitat, limit: pageSize, cursor: state.nextCursor }, controller.signal)
      .then((page) =>
        setState((s) =>
          s.key !== key
            ? s
            : {
                ...s,
                loadingMore: false,
                items: [...s.items, ...page.items],
                total: page.total,
                nextCursor: page.next_cursor,
              },
        ),
      )
      .catch((error) => {
        if (!isAbortError(error)) {
          setState((s) => (s.key !== key ? s : { ...s, loadingMore: false, status: 'error' }))
        }
      })
  }, [key, q, habitat, pageSize, state.nextCursor, state.loadingMore])

  const retry = useCallback(() => {
    if (state.items.length > 0) {
      loadMore()
    } else {
      setState((s) => ({ ...s, status: 'loading' }))
      setAttempt((n) => n + 1)
    }
  }, [state.items.length, loadMore])

  return {
    status: state.status,
    items: state.items,
    total: state.total,
    hasMore: state.nextCursor !== null,
    loadingMore: state.loadingMore,
    loadMore,
    retry,
  }
}
