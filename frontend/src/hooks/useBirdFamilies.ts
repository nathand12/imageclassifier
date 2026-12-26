// The bird families for the filter on Browse. They never change, so they are loaded once.

import { useEffect, useState } from 'react'
import { listFamilies } from '../api/birds'

let loaded: string[] = []

export function useBirdFamilies(): string[] {
  const [families, setFamilies] = useState(loaded)
  useEffect(() => {
    if (loaded.length > 0) return
    const controller = new AbortController()
    listFamilies(controller.signal)
      .then((names) => {
        loaded = names
        setFamilies(names)
      })
      .catch(() => {
        // The filter then only offers "All families".
      })
    return () => controller.abort()
  }, [])
  return families
}
