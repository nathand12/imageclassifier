// The user's sightings, loaded from /api/sightings.
// Lives once, in App, and is passed down as props.

import { useCallback, useEffect, useState } from 'react'
import { addSighting, listSightings, removeSighting } from '../api/sightings'
import { errorMessage, isAbortError } from '../api/http'
import { toSightings } from '../lib/toSightings'
import type { SightingRow } from '../types/api'
import type { Sightings } from '../types/view'

export type UseSightings = {
  sightings: Sightings // bird id -> Sighting. A bird that was never seen has no entry.
  loaded: boolean
  error: string | null // a short message after a failure; cleared by the next success
  add: (birdId: string) => Promise<void> // + button: one manual sighting
  remove: (birdId: string) => Promise<void> // - button: removes the newest manual one
  reload: () => Promise<void> // call after a review: the backend changed sightings
}

export function useSightings(): UseSightings {
  const [rows, setRows] = useState<SightingRow[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      setRows(await listSightings())
      setLoaded(true)
      setError(null)
    } catch (e) {
      if (!isAbortError(e)) setError(errorMessage(e, "Your sightings didn't load."))
    }
  }, [])

  useEffect(() => {
    // Load once when the signed-in app appears.
    const controller = new AbortController()
    listSightings(controller.signal)
      .then((list) => {
        setRows(list)
        setLoaded(true)
      })
      .catch((e) => {
        if (!isAbortError(e)) setError(errorMessage(e, "Your sightings didn't load."))
      })
    return () => controller.abort()
  }, [])

  // The count on screen changes only when the request succeeds.
  const change = useCallback(async (call: () => Promise<SightingRow[]>, fallback: string) => {
    try {
      setRows(await call())
      setError(null)
    } catch (e) {
      setError(errorMessage(e, fallback))
    }
  }, [])

  const add = useCallback(
    (birdId: string) => change(() => addSighting(birdId), "That sighting wasn't saved."),
    [change],
  )
  const remove = useCallback(
    (birdId: string) => change(() => removeSighting(birdId), "That sighting wasn't removed."),
    [change],
  )

  return { sightings: toSightings(rows), loaded, error, add, remove, reload }
}
