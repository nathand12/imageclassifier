// One page of the user's photos for My photos. Starts again when the search changes, throws away
// answers that belong to an older one, and keeps asking while a photo on the page is still being
// identified.

import { useCallback, useEffect, useState } from 'react'
import { isAbortError } from '../api/http'
import { listPhotos, type PhotoSearch } from '../api/photos'
import type { Period } from '../lib/uploadTime'
import type { PhotoShow, PhotoSort, PhotoSummary } from '../types/api'

const PENDING_POLL_MS = 3000
const NONE: PhotoSummary[] = []

export type PhotoFilter = {
  show: PhotoShow
  species: string | null // a species id
  q: string
  sort: PhotoSort
  uploaded?: Period | null // only photos uploaded then
  grouped?: boolean // one item for all photos of a group
  page: number // 1 is the first
}

export type PhotosResult = {
  status: 'loading' | 'error' | 'ready'
  items: PhotoSummary[] // empty while loading
  total: number // photos on all pages; the last known number while loading
  retry: () => void // repeats the request that failed
  reload: () => Promise<void> // the photos changed: loads the page again and keeps it on screen
}

type Answer = {
  key: string // which search it belongs to
  status: 'error' | 'ready'
  items: PhotoSummary[]
  total: number
}

export function usePhotos(filter: PhotoFilter, pageSize = 24): PhotosResult {
  const key = JSON.stringify({ ...filter, limit: pageSize })
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    listPhotos(JSON.parse(key) as PhotoSearch, controller.signal)
      .then(({ items, total }) => setAnswer({ key, status: 'ready', items, total }))
      .catch((error) => {
        if (!isAbortError(error)) setAnswer({ key, status: 'error', items: NONE, total: 0 })
      })
    return () => controller.abort()
  }, [key, attempt])

  const current = answer?.key === key ? answer : null
  const items = current?.items ?? NONE

  // A photo that is still being identified: look again until it is done. Only the cards that
  // are already there change, so nothing moves under the user's pointer.
  const pending = items.some((photo) => photo.status === 'PENDING')
  useEffect(() => {
    if (!pending) return
    const controller = new AbortController()
    const timer = setInterval(() => {
      listPhotos(JSON.parse(key) as PhotoSearch, controller.signal)
        .then((page) => {
          const fresh = new Map(page.items.map((photo) => [photo.id, photo]))
          setAnswer((old) =>
            old?.key !== key
              ? old
              : { ...old, items: old.items.map((photo) => fresh.get(photo.id) ?? photo) },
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
  }, [pending, key])

  const retry = useCallback(() => {
    setAnswer(null)
    setAttempt((n) => n + 1)
  }, [])

  const reload = useCallback(async () => {
    try {
      const { items, total } = await listPhotos(JSON.parse(key) as PhotoSearch)
      setAnswer((old) => (old?.key === key ? { key, status: 'ready', items, total } : old))
    } catch {
      setAnswer((old) => (old?.key === key ? { key, status: 'error', items: NONE, total: 0 } : old))
    }
  }, [key])

  return { status: current?.status ?? 'loading', items, total: answer?.total ?? 0, retry, reload }
}
