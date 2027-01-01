// The species on the user's photos, for the filter on My photos. An empty list while it
// loads or when the request failed: the page works without it. Asks again when
// `changed` does.

import { useEffect, useState } from 'react'
import { listPhotoSpecies } from '../api/photos'
import type { PhotoSpecies } from '../types/api'

export function usePhotoSpecies(changed?: unknown): PhotoSpecies[] {
  const [species, setSpecies] = useState<PhotoSpecies[]>([])
  useEffect(() => {
    const controller = new AbortController()
    listPhotoSpecies(controller.signal)
      .then(setSpecies)
      .catch(() => {
        // Cancelled or failed: keep the empty list.
      })
    return () => controller.abort()
  }, [changed])
  return species
}
