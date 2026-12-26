// Puts the settings that change how the whole app looks on <html>, where the CSS reads them.

import { useLayoutEffect } from 'react'
import { usePreferences } from '../lib/preferences'

export function useAppearance(): void {
  const { textSize, birdColors, motion } = usePreferences()
  useLayoutEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--text-size', String(textSize / 100))
    root.dataset.colors = birdColors ? 'on' : 'off'
    root.dataset.motion = motion ? 'on' : 'off'
  }, [textSize, birdColors, motion])
}
