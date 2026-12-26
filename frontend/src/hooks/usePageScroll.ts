// Where a page is scrolled to. A new page, or a new page of a list, starts at the top; going back
// returns to the place the user left.

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { useLocation, useNavigationType } from 'react-router'

const PATIENCE_MS = 3000 // a list has to load before its old place exists

export function usePageScroll(ref: RefObject<HTMLElement | null>): void {
  const { key, pathname, search } = useLocation()
  const goingBack = useNavigationType() === 'POP'
  const page = new URLSearchParams(search).get('page')
  const places = useRef(new Map<string, number>()) // history entry -> how far down
  const current = useRef(key)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const remember = () => places.current.set(current.current, element.scrollTop)
    element.addEventListener('scroll', remember, { passive: true })
    return () => element.removeEventListener('scroll', remember)
  }, [ref])

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    current.current = key
    const place = goingBack ? (places.current.get(key) ?? 0) : 0
    element.scrollTop = place
    if (place === 0) return

    const until = performance.now() + PATIENCE_MS
    let frame = requestAnimationFrame(function settle() {
      if (element.scrollHeight - element.clientHeight >= place) element.scrollTop = place
      else if (performance.now() < until) frame = requestAnimationFrame(settle)
    })
    const stop = () => cancelAnimationFrame(frame) // the user scrolls: leave it to them
    element.addEventListener('wheel', stop, { passive: true })
    element.addEventListener('pointerdown', stop)
    return () => {
      stop()
      element.removeEventListener('wheel', stop)
      element.removeEventListener('pointerdown', stop)
    }
    // The key changes with every filter too; only a new page moves the paper.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, pathname, page])

  // A changed filter is an entry of its own in the history, at the same place.
  useEffect(() => {
    current.current = key
  }, [key])
}
