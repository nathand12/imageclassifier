// One photo with its birds. Loads when the id changes, cancels the old request,
// and offers the actions of the Photo notes page: review a bird, try the model again, delete.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ApiError, isAbortError } from '../api/http'
import { deletePhoto, fetchPhoto, reclassifyPhoto, reviewDetection } from '../api/photos'
import { changePlaceOf } from '../lib/photoSource'
import { addDeletedPhoto } from '../lib/storage'
import { toPhotoView } from '../lib/toPhotoView'
import type { Photo, ReviewAction } from '../types/api'
import type { PhotoView } from '../types/view'

const PENDING_POLL_MS = 2000

export type UsePhotoResult =
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | { status: 'notFound' }
  | {
      status: 'ready'
      photo: PhotoView
      // Rejects with an ApiError when the backend refuses; the screen stays as it was.
      review: (detectionId: number, action: ReviewAction, speciesId?: string) => Promise<void>
      reclassify: () => Promise<void> // asks the model again (only for a FAILED photo)
      changePlace: (place: string | null) => Promise<void> // the model may look again
      remove: () => Promise<void> // deletes the photo
    }

type PhotoState = {
  id: string // which photo this state belongs to
  status: 'loading' | 'error' | 'notFound' | 'ready'
  photo: Photo | null
}

export function usePhoto(id: string): UsePhotoResult {
  const [state, setState] = useState<PhotoState>({ id, status: 'loading', photo: null })
  const [attempt, setAttempt] = useState(0)

  // A different photo: start from "loading" (allowed during render, React re-runs it at once).
  if (state.id !== id) setState({ id, status: 'loading', photo: null })

  useEffect(() => {
    const controller = new AbortController()
    fetchPhoto(id, controller.signal)
      .then((photo) => setState((s) => (s.id !== id ? s : { id, status: 'ready', photo })))
      .catch((error) => {
        if (isAbortError(error)) return
        const notFound = error instanceof ApiError && error.status === 404
        setState((s) =>
          s.id !== id ? s : { id, status: notFound ? 'notFound' : 'error', photo: null },
        )
      })
    return () => controller.abort() // a slow answer for an old id must not land
  }, [id, attempt])

  // The model is still working on the photo: look again until it is done.
  const pending = state.photo?.status === 'PENDING'
  useEffect(() => {
    if (!pending) return
    const controller = new AbortController()
    const timer = setInterval(() => {
      fetchPhoto(id, controller.signal)
        .then((photo) => setState((s) => (s.id !== id ? s : { id, status: 'ready', photo })))
        .catch(() => {
          // Cancelled or failed: the next turn tries again.
        })
    }, PENDING_POLL_MS)
    return () => {
      clearInterval(timer)
      controller.abort()
    }
  }, [id, pending])

  const retry = useCallback(() => {
    setState({ id, status: 'loading', photo: null })
    setAttempt((n) => n + 1)
  }, [id])

  const review = useCallback(
    async (detectionId: number, action: ReviewAction, speciesId?: string) => {
      const updated = await reviewDetection(detectionId, action, speciesId)
      // Swap the one changed bird into the photo we already hold.
      setState((s) =>
        s.id !== id || !s.photo
          ? s
          : {
              ...s,
              photo: {
                ...s.photo,
                detections: s.photo.detections.map((d) => (d.id === updated.id ? updated : d)),
              },
            },
      )
    },
    [id],
  )

  const reclassify = useCallback(async () => {
    const photo = await reclassifyPhoto(id)
    setState((s) => (s.id !== id ? s : { id, status: 'ready', photo }))
  }, [id])

  const changePlace = useCallback(
    async (place: string | null) => {
      const photo = await changePlaceOf(id, place)
      setState((s) => (s.id !== id ? s : { id, status: 'ready', photo }))
    },
    [id],
  )

  const linked = state.photo?.linked_sha256
  const remove = useCallback(async () => {
    await deletePhoto(id)
    if (linked) addDeletedPhoto(linked) // it is still in the folder, but it is not new
  }, [id, linked])

  const view = useMemo(() => (state.photo ? toPhotoView(state.photo) : null), [state.photo])

  if (state.status === 'ready' && view) {
    return { status: 'ready', photo: view, review, reclassify, changePlace, remove }
  }
  if (state.status === 'error') return { status: 'error', retry }
  if (state.status === 'notFound') return { status: 'notFound' }
  return { status: 'loading' }
}
