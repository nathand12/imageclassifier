import { http, HttpResponse } from 'msw'
import { findBird, toSummary } from '../fixtures/birds'
import { state, userData, type SightingRecord } from '../state'
import { check, currentUserId, problem } from './helpers'

// One row per species with at least one sighting, newest last_seen first.
export function sightingRows(userId: number) {
  const bySpecies = new Map<string, typeof records>()
  const records = userData(userId).sightings
  for (const r of records) bySpecies.set(r.speciesId, [...(bySpecies.get(r.speciesId) ?? []), r])
  const rows = [...bySpecies.entries()].map(([speciesId, list]) => {
    const times = list.map((r) => r.at).sort()
    const bird = findBird(speciesId)
    return {
      species_id: speciesId,
      name: bird?.common_name ?? speciesId,
      count: countOf(userId, list),
      manual_count: list.filter((r) => r.kind === 'manual').length,
      first_seen: times[0],
      last_seen: times[times.length - 1],
      photo: bird ? toSummary(bird).photo : null,
      colors: bird?.appearance.colors ?? { primary: [], accent: [] },
    }
  })
  return rows.sort((a, b) => b.last_seen.localeCompare(a.last_seen))
}

// Every bird on a photo counts, but photos of a group count once: as many birds as the photo
// that shows the most.
function countOf(userId: number, list: SightingRecord[]): number {
  const { photos, groups } = userData(userId)
  const most = new Map<string, number>()
  for (const photo of photos) {
    const birds = list.filter((s) => photo.detections.some((d) => d.id === s.detectionId)).length
    const group = groups.get(photo.id)
    const moment = group === undefined ? `photo ${photo.id}` : `group ${group}`
    most.set(moment, Math.max(most.get(moment) ?? 0, birds))
  }
  const manual = list.filter((s) => s.detectionId === null).length
  return [...most.values()].reduce((sum, birds) => sum + birds, manual)
}

export const sightingHandlers = [
  http.get('/api/sightings', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    return HttpResponse.json({ items: sightingRows(currentUserId()) })
  }),

  http.post('/api/sightings', async ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const body = (await request.json()) as { species_id?: string }
    if (!body.species_id || !findBird(body.species_id)) {
      return problem(400, 'Some fields are not valid.', [
        { field: 'species_id', message: 'unknown species' },
      ])
    }
    userData(currentUserId()).sightings.push({
      id: state.nextSightingId++,
      speciesId: body.species_id,
      kind: 'manual',
      at: new Date().toISOString(),
      detectionId: null,
    })
    return HttpResponse.json({ items: sightingRows(currentUserId()) }, { status: 201 })
  }),

  http.delete('/api/sightings/latest', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const speciesId = new URL(request.url).searchParams.get('species_id') ?? ''
    const data = userData(currentUserId())
    const manual = data.sightings.filter((s) => s.speciesId === speciesId && s.kind === 'manual')
    if (manual.length === 0) return problem(409, 'There is no sighting to remove.')
    const newest = manual.sort((a, b) => b.at.localeCompare(a.at))[0]
    data.sightings = data.sightings.filter((s) => s.id !== newest.id)
    return HttpResponse.json({ items: sightingRows(currentUserId()) })
  }),
]
