// The bird of the day, from the user's own area when the settings name one.

import { useEffect, useState } from 'react'
import { fetchDailyBird } from '../api/birds'
import { statesOf } from '../lib/places'
import type { BirdSummary } from '../types/api'

// The day on the user's clock: "2026-12-26".
function today(): string {
  const now = new Date()
  const two = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

export function useDailyBird(home: string): BirdSummary | null {
  const [bird, setBird] = useState<BirdSummary | null>(null)
  const states = statesOf(home).join(',')
  const date = today()
  useEffect(() => {
    const controller = new AbortController()
    fetchDailyBird(date, states, controller.signal)
      .then(setBird)
      .catch(() => {
        // The card is a bonus: without an answer it stays away.
      })
    return () => controller.abort()
  }, [date, states])
  return bird
}
