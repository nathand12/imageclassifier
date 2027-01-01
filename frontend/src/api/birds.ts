// Bird endpoints.

import type { BirdSort } from '../lib/preferences'
import type { Bird, BirdListResponse, BirdSummary } from '../types/api'
import { request } from './http'

// GET /api/birds/{id}. Throws ApiError 404 when the id is unknown.
export function fetchBird(id: string, signal?: AbortSignal): Promise<Bird> {
  return request<Bird>(`/api/birds/${encodeURIComponent(id)}`, { signal })
}

// What to list. Every part is optional; a part that is empty or missing does not filter.
export type BirdSearch = {
  q?: string // part of a common or scientific name
  habitat?: string | null // "Forest"
  states?: string // "ME,NH": found in any of them
  family?: string | null // "Hummingbirds"
  color?: string | null // a main color: "red"
  size?: string | null // "very small" to "very large"
  seen?: string | null // "true": birds the user has seen, "false": the others
  sort?: BirdSort
  limit?: number // default 24, at most 200
  page?: number // 1 is the first
}

// GET /api/birds. Sorted by common name unless `sort` says otherwise.
export function searchBirds(
  search: BirdSearch = {},
  signal?: AbortSignal,
): Promise<BirdListResponse> {
  return request<BirdListResponse>('/api/birds', { query: search, signal })
}

// GET /api/birds/families: the names for the family filter.
export function listFamilies(signal?: AbortSignal): Promise<string[]> {
  return request<string[]>('/api/birds/families', { signal })
}

// GET /api/birds/daily: one bird for the day, from the given states if there are any.
export function fetchDailyBird(
  date: string,
  states: string,
  signal?: AbortSignal,
): Promise<BirdSummary> {
  return request<BirdSummary>('/api/birds/daily', { query: { date, states }, signal })
}

// PATCH /api/home: the states where the user looks for birds.
export function saveHome(states: string[]): Promise<void> {
  return request<void>('/api/home', { method: 'PATCH', body: { states } })
}
