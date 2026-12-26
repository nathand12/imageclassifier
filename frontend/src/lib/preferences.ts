// The user's settings, kept in this browser. Components read them with usePreferences().

import { useSyncExternalStore } from 'react'
import { readText, writeText } from './storage'

export const PAGE_SIZES = [24, 48, 96] as const
export const TEXT_SIZES = [100, 115, 130] as const
export const RECENT_LIMITS = [0, 10, 30] as const
export const BIRD_SORTS = [
  { value: 'name', label: 'Name, A to Z' },
  { value: 'name_desc', label: 'Name, Z to A' },
  { value: 'family', label: 'Family' },
  { value: 'common', label: 'Most reported' },
  { value: 'rare', label: 'Least reported' },
  { value: 'smallest', label: 'Smallest first' },
  { value: 'largest', label: 'Largest first' },
] as const

export type BirdSort = (typeof BIRD_SORTS)[number]['value']
export type Units = 'both' | 'us' | 'metric'

export type Preferences = {
  pageSize: number // birds on one page of Browse
  sort: BirdSort // the order Browse starts with
  home: string // a state, province or region (lib/places.ts); '' when not chosen
  units: Units
  textSize: number // percent
  birdColors: boolean // pages take the colors of their bird
  motion: boolean // fades and slides
  recentLimit: number // birds kept in the side tabs
  sidebarWidth: number // px; 0 is folded away
}

export const SIDEBAR = { min: 200, start: 280, max: 560 }

export const DEFAULTS: Preferences = {
  pageSize: 48,
  sort: 'name',
  home: '',
  units: 'both',
  textSize: 100,
  birdColors: true,
  motion: true,
  recentLimit: 30,
  sidebarWidth: SIDEBAR.start,
}

const KEY = 'fieldguide.preferences.v1'

// Only known names with a value of the right kind; anything else becomes the default.
function parse(text: string | null): Preferences {
  const result: Preferences = { ...DEFAULTS }
  if (!text) return result
  try {
    const saved = JSON.parse(text) as Record<string, unknown>
    for (const name of Object.keys(DEFAULTS) as (keyof Preferences)[]) {
      if (typeof saved?.[name] === typeof DEFAULTS[name]) {
        Object.assign(result, { [name]: saved[name] })
      }
    }
  } catch {
    // Not our data: start with the defaults.
  }
  return result
}

let text: string | null = null
let current = DEFAULTS
const listeners = new Set<() => void>()

// Reads the saved text each time and parses it only when it changed, so the object stays the
// same between changes (which useSyncExternalStore needs).
export function getPreferences(): Preferences {
  const saved = readText(KEY)
  if (saved !== text) {
    text = saved
    current = parse(saved)
  }
  return current
}

export function setPreferences(change: Partial<Preferences>): void {
  writeText(KEY, JSON.stringify({ ...getPreferences(), ...change }))
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(subscribe, getPreferences)
}
