// Towns that match what the user typed. Waits until typing stops.

import { useEffect, useState } from 'react'
import { isAbortError } from '../api/http'
import { searchPlaces } from '../api/photos'
import { useDebouncedValue } from './useDebouncedValue'

export type PlaceSearch = {
  status: 'idle' | 'loading' | 'error' | 'ready' // idle: too little text to search
  names: string[]
}

const MIN_LETTERS = 2

export function usePlaceSearch(text: string): PlaceSearch {
  const q = useDebouncedValue(text.trim(), 250)
  const [found, setFound] = useState<{ q: string; names: string[] | null }>({ q: '', names: [] })

  useEffect(() => {
    if (q.length < MIN_LETTERS) return
    const controller = new AbortController()
    searchPlaces(q, controller.signal)
      .then((places) => setFound({ q, names: places.map((place) => place.name) }))
      .catch((error) => {
        if (!isAbortError(error)) setFound({ q, names: null })
      })
    return () => controller.abort()
  }, [q])

  if (q.length < MIN_LETTERS) return { status: 'idle', names: [] }
  if (found.q !== q) return { status: 'loading', names: [] }
  return found.names ? { status: 'ready', names: found.names } : { status: 'error', names: [] }
}
