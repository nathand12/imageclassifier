// A paged list of the user's photos for My photos. Starts again when the search changes,
// throws away answers that belong to an older one, and keeps asking while a photo on the list
// is still being identified.

import { useCallback, useEffect, useRef, useState } from 'react'
import { isAbortError } from '../api/http'
import { listPhotos } from '../api/photos'
import type { PhotoShow, PhotoSort, PhotoSummary } from '../types/api'

const PENDING_POLL_MS = 3000

export type PhotoFilter = {
  show: PhotoShow
  species: string | null // a species id
  q: string
  sort: PhotoSort
}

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

export function usePhotos(filter: PhotoFilter, pageSize = 24): PhotosResult {
  const { show, species, q, sort } = filter
  const key = JSON.stringify([show, species, q, sort, pageSize])
  const [state, setState] = useState<ListState>(() => emptyState(key))
  const [attempt, setAttempt] = useState(0)
  const moreController = useRef<AbortController | null>(null)

  // A new filter: start from an empty list (allowed during render, React re-runs it at once).
  if (state.key !== key) setState(emptyState(key))

  // First page.
  useEffect(() => {
    const controller = new AbortController()
    listPhotos({ show, species, q, sort, limit: pageSize }, controller.signal)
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
  }, [key, attempt, show, species, q, sort, pageSize])

  // A photo that is still being identified: look again until it is done. Only the cards that
  // are already there change, so nothing moves under the user's pointer.
  const pending = state.items.some((photo) => photo.status === 'PENDING')
  const shown = Math.min(100, state.items.length)
  useEffect(() => {
    if (!pending) return
    const controller = new AbortController()
    const timer = setInterval(() => {
      listPhotos({ show, species, q, sort, limit: shown }, controller.signal)
        .then((page) => {
          const fresh = new Map(page.items.map((photo) => [photo.id, photo]))
          setState((s) =>
            s.key !== key
              ? s
              : { ...s, items: s.items.map((photo) => fresh.get(photo.id) ?? photo) },
          )
        })
        .catch(() => {
          // Cancelled or failed: the next turn tries again.
        })
    }, PENDING_POLL_MS)
    return () => {
      clearInterval(timer)
      controller.abort()
    }
  }, [pending, shown, key, show, species, q, sort])

  const loadMore = useCallback(() => {
    if (state.nextCursor === null || state.loadingMore) return
    const controller = new AbortController()
    moreController.current = controller
    setState((s) => ({ ...s, loadingMore: true, status: 'ready' }))
    listPhotos(
      { show, species, q, sort, limit: pageSize, cursor: state.nextCursor },
      controller.signal,
    )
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
  }, [key, show, species, q, sort, pageSize, state.nextCursor, state.loadingMore])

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
