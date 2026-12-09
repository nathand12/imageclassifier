// Sighting endpoints (API.md section 6). Writes answer with the whole list.

import type { SightingRow, SightingsResponse } from '../types/api'
import { request } from './http'

// GET /api/sightings. Newest last_seen first.
export async function listSightings(signal?: AbortSignal): Promise<SightingRow[]> {
  const answer = await request<SightingsResponse>('/api/sightings', { signal })
  return answer.items
}

// POST /api/sightings: one manual sighting (the + button). 400 for an unknown species.
export async function addSighting(speciesId: string): Promise<SightingRow[]> {
  const answer = await request<SightingsResponse>('/api/sightings', {
    method: 'POST',
    body: { species_id: speciesId },
  })
  return answer.items
}

// DELETE /api/sightings/latest?species_id=: removes the newest manual sighting
// (the - button). 409 when there is none.
export async function removeSighting(speciesId: string): Promise<SightingRow[]> {
  const answer = await request<SightingsResponse>('/api/sightings/latest', {
    method: 'DELETE',
    query: { species_id: speciesId },
  })
  return answer.items
}
