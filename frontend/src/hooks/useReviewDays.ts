// The days on which the photos of the waiting birds were identified, for the filter of the review.
// Asks again when `changed` does. Keeps the last answer when that fails: the review works without.

import { useEffect, useState } from 'react'
import { listReviewDays } from '../api/photos'
import type { ReviewDay } from '../types/api'

export function useReviewDays(changed: unknown): ReviewDay[] {
  const [days, setDays] = useState<ReviewDay[]>([])
  useEffect(() => {
    const controller = new AbortController()
    listReviewDays(controller.signal)
      .then(setDays)
      .catch(() => {})
    return () => controller.abort()
  }, [changed])
  return days
}
