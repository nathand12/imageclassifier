// One bird by id. Remembers every bird it has loaded, so opening the same
// bird again shows it at once. Cancels the request when the id changes.

import { useEffect, useState } from 'react'
import { fetchBird } from '../api/birds'
import { ApiError, isAbortError } from '../api/http'
import { toBirdView } from '../lib/toBirdView'
import type { BirdView } from '../types/view'

export type BirdResult =
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | { status: 'notFound' }
  | { status: 'ready'; bird: BirdView }

// Lives outside the hook so it survives page changes. Cleared when the page reloads.
const cache = new Map<string, BirdView>()

// For tests only: forget every loaded bird.
export function clearBirdCache(): void {
  cache.clear()
}

// Loads a bird before it is needed. A failure does not matter: `useBird` asks again.
export async function preloadBird(id: string): Promise<BirdView | null> {
  const known = cache.get(id)
  if (known) return known
  try {
    const bird = toBirdView(await fetchBird(id))
    cache.set(id, bird)
    return bird
  } catch {
    return null
  }
}

// What went wrong for one id. "Loaded" needs no entry: the bird is then in the cache.
type Failure = { id: string; kind: 'error' | 'notFound' }

export function useBird(id: string): BirdResult {
  const [failure, setFailure] = useState<Failure | null>(null)
  const [, setLoadedId] = useState<string | null>(null) // changing it re-renders when the cache fills
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (cache.has(id)) return
    const controller = new AbortController()
    fetchBird(id, controller.signal)
      .then((bird) => {
        cache.set(id, toBirdView(bird))
        setLoadedId(id)
      })
      .catch((error) => {
        if (controller.signal.aborted || isAbortError(error)) return // the id changed: a newer request is running
        const notFound = error instanceof ApiError && error.status === 404
        setFailure({ id, kind: notFound ? 'notFound' : 'error' })
      })
    return () => controller.abort()
  }, [id, attempt])

  const cached = cache.get(id)
  if (cached) return { status: 'ready', bird: cached }
  if (failure && failure.id === id) {
    if (failure.kind === 'notFound') return { status: 'notFound' }
    return {
      status: 'error',
      retry: () => {
        setFailure(null)
        setAttempt((n) => n + 1)
      },
    }
  }
  return { status: 'loading' }
}
