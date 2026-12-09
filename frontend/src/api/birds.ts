// Bird endpoints (API.md section 5).

import type { Bird, BirdListResponse } from '../types/api'
import { request } from './http'

// GET /api/birds/{id}. Throws ApiError 404 when the id is unknown.
export function fetchBird(id: string, signal?: AbortSignal): Promise<Bird> {
  return request<Bird>(`/api/birds/${encodeURIComponent(id)}`, { signal })
}

export type BirdSearch = {
  q?: string // part of a common or scientific name; empty matches every bird
  habitat?: string | null // one value of habitat.primary, e.g. "Forest"
  limit?: number // default 24, at most 100
  cursor?: string | null // exactly what next_cursor gave you
}

// GET /api/birds?q=&habitat=&limit=&cursor=. Sorted by common name.
export function searchBirds(
  search: BirdSearch = {},
  signal?: AbortSignal,
): Promise<BirdListResponse> {
  return request<BirdListResponse>('/api/birds', {
    query: { q: search.q, habitat: search.habitat, limit: search.limit, cursor: search.cursor },
    signal,
  })
}
