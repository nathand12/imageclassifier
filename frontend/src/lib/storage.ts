// The only file that touches localStorage.
// Every read and write is wrapped in try/catch: if storage is blocked or holds garbage,
// the app starts empty and keeps working in memory. It never shows an error for this.

import type { RecentBird } from '../types/view'

export const RECENT_KEY = 'fieldguide.recent.v1'
export const PLACE_KEY = 'fieldguide.place.v1'
export const DELETED_KEY = 'fieldguide.deletedphotos.v1'
export const DOUBTS_KEY = 'fieldguide.doubts.v1'
export const MAX_RECENT = 30 // enough to fill the side tabs and the stack below them

export function readText(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeText(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Storage is full or blocked: ignore, the value stays in memory only.
  }
}

function isRecentBird(value: unknown): value is RecentBird {
  if (typeof value !== 'object' || value === null) return false
  const bird = value as Record<string, unknown>
  return (
    typeof bird.id === 'string' && typeof bird.name === 'string' && typeof bird.pop === 'string'
  )
}

// Newest first, at most 30, no duplicate ids. Entries that fail validation are dropped.
export function loadRecent(): RecentBird[] {
  const text = readText(RECENT_KEY)
  if (!text) return []
  try {
    const parsed: unknown = JSON.parse(text)
    if (!Array.isArray(parsed)) return []
    const result: RecentBird[] = []
    for (const item of parsed) {
      if (isRecentBird(item) && !result.some((bird) => bird.id === item.id)) {
        result.push({ id: item.id, name: item.name, pop: item.pop })
      }
    }
    return result.slice(0, MAX_RECENT)
  } catch {
    return []
  }
}

export function saveRecent(recent: RecentBird[]): void {
  writeText(RECENT_KEY, JSON.stringify(recent.slice(0, MAX_RECENT)))
}

export function clearRecent(): void {
  try {
    window.localStorage.removeItem(RECENT_KEY)
  } catch {
    // Nothing to do.
  }
}

// Where the last photos were taken: most people take many photos in one place.
export function loadPlace(): string | null {
  return readText(PLACE_KEY) || null
}

export function savePlace(place: string | null): void {
  writeText(PLACE_KEY, place ?? '')
}

// The birds the user said "no" to in the review and has not named yet.
export function loadDoubts(): number[] {
  return loadList(DOUBTS_KEY).filter((id) => typeof id === 'number')
}

export function saveDoubts(ids: number[]): void {
  writeText(DOUBTS_KEY, JSON.stringify(ids))
}

// Photos (by content) that the user deleted here while they are still in a photo folder.
export function loadDeletedPhotos(): string[] {
  return loadList(DELETED_KEY).filter((sha256) => typeof sha256 === 'string')
}

export function addDeletedPhoto(sha256: string): void {
  writeText(DELETED_KEY, JSON.stringify([...new Set([...loadDeletedPhotos(), sha256])]))
}

function loadList(key: string): unknown[] {
  try {
    const parsed: unknown = JSON.parse(readText(key) ?? '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}
