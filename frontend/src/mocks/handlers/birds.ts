import { http, HttpResponse } from 'msw'
import { ALL_BIRDS, findBird, toSummary } from '../fixtures/birds'
import type { Bird } from '../../types/api'
import { state, userData } from '../state'
import { check, currentUserId, pageOf, problem, readPaging } from './helpers'

// The filters that narrow the list, from the address.
function matching(url: URL, seen: Set<string>): Bird[] {
  const read = (name: string) => (url.searchParams.get(name) ?? '').trim().toLowerCase()
  const [q, habitat, family, color, size] = ['q', 'habitat', 'family', 'color', 'size'].map(read)
  const states = read('states').split(',').filter(Boolean)
  const spotted = read('seen')
  return ALL_BIRDS.filter(
    (b) =>
      (!q ||
        b.common_name.toLowerCase().includes(q) ||
        b.scientific_name.toLowerCase().includes(q)) &&
      (!habitat ||
        [b.habitat.primary, ...(b.habitat.also ?? [])].some((h) => h?.toLowerCase() === habitat)) &&
      (!states.length || states.some((s) => s.toUpperCase() in (b.range.states ?? {}))) &&
      (!family || (b.taxonomy.family_common ?? '').toLowerCase() === family) &&
      (!color || (b.appearance.colors?.primary ?? []).includes(color)) &&
      (!size || b.size.size_class === size) &&
      (!spotted || seen.has(b.id) === (spotted === 'true')),
  )
}

export const birdHandlers = [
  http.get('/api/birds/families', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const names = ALL_BIRDS.map((b) => b.taxonomy.family_common).filter((name) => name !== null)
    return HttpResponse.json([...new Set(names)].sort())
  }),

  http.get('/api/birds/daily', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const bird = findBird('test_cc0_photo_bird')
    return bird ? HttpResponse.json(toSummary(bird)) : problem(404, 'No bird today.')
  }),

  http.patch('/api/home', async ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    state.home = ((await request.json()) as { states: string[] }).states
    return new HttpResponse(null, { status: 204 })
  }),

  http.get('/api/birds/:id', ({ request, params }) => {
    const failed = check(request)
    if (failed) return failed
    const bird = findBird(String(params.id))
    return bird ? HttpResponse.json(bird) : problem(404, "We couldn't find that bird.")
  }),

  http.get('/api/birds', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const url = new URL(request.url)
    const paging = readPaging(url)
    if (!paging) return problem(400, 'The limit or cursor is not valid.')
    const seen = new Set(userData(currentUserId()).sightings.map((s) => s.speciesId))
    const matches = matching(url, seen).map(toSummary) // already sorted by common name
    if (url.searchParams.get('sort') === 'name_desc') matches.reverse()
    const page = Number(url.searchParams.get('page') ?? 1)
    const offset = paging.offset || (page - 1) * paging.limit
    return HttpResponse.json(pageOf(matches, paging.limit, offset))
  }),
]
