// A paged list of the user's photos for My photos. Starts again when `show` changes
// and throws away answers that belong to an older filter.

import { useCallback, useEffect, useRef, useState } from 'react'
import { isAbortError } from '../api/http'
import { listPhotos } from '../api/photos'
import type { PhotoShow, PhotoSummary } from '../types/api'

export type PhotosResult = {
  status: 'loading' | 'error' | 'ready'
  items: PhotoSummary[]
  total: number // photos matching the filter, not only the loaded ones
  hasMore: boolean
  loadingMore: boolean // true while "Load more" runs
  loadMore: () => void
  retry: () => void // repeats the request that failed
}

type ListState = {
  key: string // which filter these results belong to
  status: 'loading' | 'error' | 'ready'
  items: PhotoSummary[]
  total: number
  nextCursor: string | null
  loadingMore: boolean
}

function emptyState(key: string): ListState {
  return { key, status: 'loading', items: [], total: 0, nextCursor: null, loadingMore: false }
}

export function usePhotos(show: PhotoShow, pageSize = 24): PhotosResult {
  const key = `${show}:${pageSize}`
  const [state, setState] = useState<ListState>(() => emptyState(key))
  const [attempt, setAttempt] = useState(0)
  const moreController = useRef<AbortController | null>(null)

  // A new filter: start from an empty list (allowed during render, React re-runs it at once).
  if (state.key !== key) setState(emptyState(key))

  // First page.
  useEffect(() => {
    const controller = new AbortController()
    listPhotos({ show, limit: pageSize }, controller.signal)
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
      moreController.current?.abort() // a "Load more" of the old filter must not land
    }
  }, [key, attempt, show, pageSize])

  const loadMore = useCallback(() => {
    if (state.nextCursor === null || state.loadingMore) return
    const controller = new AbortController()
    moreController.current = controller
    setState((s) => ({ ...s, loadingMore: true, status: 'ready' }))
    listPhotos({ show, limit: pageSize, cursor: state.nextCursor }, controller.signal)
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
  }, [key, show, pageSize, state.nextCursor, state.loadingMore])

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
