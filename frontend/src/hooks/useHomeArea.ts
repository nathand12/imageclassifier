// Tells the server where the user looks for birds: on photos without a place, the birds of that
// area become the first guess.

import { useEffect, useRef } from 'react'
import { saveHome } from '../api/birds'
import { statesOf } from '../lib/places'

export function useHomeArea(home: string): void {
  const sent = useRef('') // a browser where nothing was chosen does not clear the choice of another
  useEffect(() => {
    if (home === sent.current) return
    sent.current = home
    saveHome(statesOf(home)).catch(() => {
      sent.current = '' // without an answer the order stays as it was; it is sent again next time
    })
  }, [home])
}
