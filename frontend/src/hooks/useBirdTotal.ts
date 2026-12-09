// How many birds the guide has in all (for "SPOTTED 12 / 540"). null while unknown.

import { useEffect, useState } from 'react'
import { isAbortError } from '../api/http'
import { searchBirds } from '../api/birds'

export function useBirdTotal(): number | null {
  const [total, setTotal] = useState<number | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    searchBirds({ limit: 1 }, controller.signal)
      .then((page) => setTotal(page.total))
      .catch((error) => {
        if (!isAbortError(error)) setTotal(null) // keep showing the first number only
      })
    return () => controller.abort()
  }, [])
  return total
}
