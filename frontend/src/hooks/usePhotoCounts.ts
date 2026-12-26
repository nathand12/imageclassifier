// The number of photos behind each filter of My photos, and of birds that wait for a review.
// Asks again when `photos` changes, for example when a photo has been identified.

import { useEffect, useState } from 'react'
import { fetchPhotoCounts } from '../api/photos'
import type { PhotoCounts, PhotoSummary } from '../types/api'

export function usePhotoCounts(photos: PhotoSummary[]): PhotoCounts | null {
  const [counts, setCounts] = useState<PhotoCounts | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetchPhotoCounts(controller.signal)
      .then(setCounts)
      .catch(() => {
        // Cancelled or failed: the page works without the numbers.
      })
    return () => controller.abort()
  }, [photos])
  return counts
}
