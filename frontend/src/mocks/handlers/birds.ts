import { http, HttpResponse } from 'msw'
import { ALL_BIRDS, findBird, toSummary } from '../fixtures/birds'
import { check, pageOf, problem, readPaging } from './helpers'

export const birdHandlers = [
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
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase()
    const habitat = (url.searchParams.get('habitat') ?? '').trim().toLowerCase()
    const matches = ALL_BIRDS.filter(
      (b) =>
        (!q ||
          b.common_name.toLowerCase().includes(q) ||
          b.scientific_name.toLowerCase().includes(q)) &&
        (!habitat || (b.habitat.primary ?? '').toLowerCase() === habitat),
    ).map(toSummary) // ALL_BIRDS is already sorted by common name
    return HttpResponse.json(pageOf(matches, paging.limit, paging.offset))
  }),
]
