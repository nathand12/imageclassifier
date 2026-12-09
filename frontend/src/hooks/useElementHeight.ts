// Measures the height of an element and keeps it up to date as the window changes.
// Gives null until it is known, and for good where there is no ResizeObserver (tests).

import { useLayoutEffect, useRef, useState, type RefObject } from 'react'

export function useElementHeight<T extends HTMLElement>(): [RefObject<T | null>, number | null] {
  const ref = useRef<T>(null)
  const [height, setHeight] = useState<number | null>(null)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element || typeof ResizeObserver === 'undefined') return
    // The first report comes before the first paint, so nothing is drawn at the wrong size.
    const observer = new ResizeObserver(([entry]) => {
      const measured = Math.floor(entry.contentRect.height)
      setHeight(measured > 0 ? measured : null)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return [ref, height]
}
