// The way back to the page before this one. See BackProvider.

import { createContext, useContext } from 'react'

export type Back = {
  back: { title: string; go: () => void } | null // null: there is nowhere to go back to
  setTitle: (title: string) => void // a page says its name, for "Back to ..." on the next one
}

export const BackContext = createContext<Back>({ back: null, setTitle: () => {} })

export const useBack = (): Back => useContext(BackContext)
