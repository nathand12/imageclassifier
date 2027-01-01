// The mock API's in-memory "database". It lives only as long as the page (or test) does.
// Reload the page and the data goes back to the seed data. The one thing that survives a
// reload is "the test user is signed in" (see rememberSession), so that pressing F5 in mock
// mode does not throw you back to the login page.

import type { Photo } from '../types/api'
import { buildSeedPhotos, buildSeedSightings } from './seed'

// The one test login.
export const TEST_USER = {
  id: 1,
  username: 'tester',
  email: 'tester@example.com',
  password: 'correct-horse-battery',
}

export type SightingRecord = {
  id: number
  speciesId: string
  kind: 'photo' | 'manual'
  at: string // ISO
  detectionId: number | null // set for kind "photo"
}

export type UserData = {
  photos: Photo[]
  sightings: SightingRecord[]
  groups: Map<number, number> // photo id -> the number of its group (photos taken together)
  suggested: number[][] // photo ids that may show the same bird
}

type StoredUser = { id: number; username: string; email: string; password: string }

type MockState = {
  users: StoredUser[]
  sessionUserId: number | null
  csrf: string
  data: Map<number, UserData>
  nextUserId: number
  nextPhotoId: number
  nextDetectionId: number
  nextSightingId: number
  home: string[] // the states where the user looks for birds
}

// Things a test can change.
export const mockSettings = { uploadDelayMs: 500 }

function newToken(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

const SESSION_KEY = 'fieldguide.mock.session'

// Remembers (or forgets, with null) who is signed in, for this browser tab only.
// Storage can be missing or blocked, so every use is wrapped in try / catch.
export function rememberSession(userId: number | null): void {
  try {
    if (userId === null) sessionStorage.removeItem(SESSION_KEY)
    else sessionStorage.setItem(SESSION_KEY, String(userId))
  } catch {
    // No storage: the mock simply starts signed out after a reload.
  }
}

// Only the test user can be remembered: users registered in mock mode vanish on reload.
function rememberedSession(): number | null {
  try {
    return sessionStorage.getItem(SESSION_KEY) === String(TEST_USER.id) ? TEST_USER.id : null
  } catch {
    return null
  }
}

function freshState(): MockState {
  const photos = buildSeedPhotos()
  const data = new Map<number, UserData>()
  data.set(TEST_USER.id, {
    photos,
    sightings: buildSeedSightings(photos),
    groups: new Map(),
    suggested: [],
  })
  return {
    users: [{ ...TEST_USER }],
    sessionUserId: rememberedSession(),
    csrf: newToken(),
    data,
    nextUserId: 2,
    nextPhotoId: 100,
    nextDetectionId: 1000,
    nextSightingId: 100,
    home: [],
  }
}

export let state: MockState = freshState()

// Tests call this between tests.
export function resetMockState(): void {
  rememberSession(null) // tests always start signed out
  state = freshState()
  mockSettings.uploadDelayMs = 500
  if (typeof document !== 'undefined') {
    document.cookie = 'XSRF-TOKEN=; path=/; max-age=0'
  }
}

export function userData(userId: number): UserData {
  let found = state.data.get(userId)
  if (!found) {
    found = { photos: [], sightings: [], groups: new Map(), suggested: [] }
    state.data.set(userId, found)
  }
  return found
}

export function refreshCsrf(): void {
  state.csrf = newToken()
  setCsrfCookie()
}

export function setCsrfCookie(): void {
  if (typeof document !== 'undefined') document.cookie = `XSRF-TOKEN=${state.csrf}; path=/`
}
