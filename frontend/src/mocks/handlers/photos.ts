import { delay, http, HttpResponse } from 'msw'
import type {
  BirdTag,
  Detection,
  Photo,
  PhotoCounts,
  PhotoSpecies,
  PhotoSummary,
  ReviewItem,
} from '../../types/api'
import { findBird } from '../fixtures/birds'
import { placeholderSvg } from '../placeholderImage'
import { BOXES, PLACES, confirmedOf, makeDetection } from '../seed'
import { mockSettings, state, userData } from '../state'
import { check, currentUserId, pageOf, problem, readPaging } from './helpers'

const NO_PHOTO = "We couldn't find that photo."

function findPhoto(id: string): Photo | undefined {
  return userData(currentUserId()).photos.find((p) => String(p.id) === id)
}

// The species a bird is tagged as: the user's choice, else the best guess.
function tagOf(detection: Detection): BirdTag {
  return {
    detection_id: detection.id,
    species_id: detection.confirmed_species ?? detection.species_id,
    name: detection.confirmed?.common_name ?? detection.top[0].common_name,
    box: detection.box,
    colors: detection.confirmed?.colors ?? detection.top[0].colors,
    review_status: detection.review_status,
    needs_review: detection.needs_review,
  }
}

// The mock does not read files: the name stands in for the content.
const hashOf = (photo: Photo) => `sha-${photo.original_name}`

function tagsOf(photo: Photo): BirdTag[] {
  return photo.detections.filter((d) => d.review_status !== 'REJECTED').map(tagOf)
}

// The model was unsure and nobody looked at it yet.
const isUnsure = (bird: BirdTag) => bird.needs_review && bird.review_status === 'UNREVIEWED'

const takenAt = (photo: Photo) => photo.taken_at ?? photo.uploaded_at

function matchesText(photo: Photo, q: string): boolean {
  const words = [photo.original_name, photo.place ?? '', ...tagsOf(photo).map((b) => b.name)]
  return words.some((word) => word.toLowerCase().includes(q.toLowerCase().trim()))
}

const ORDER: Record<string, (a: Photo, b: Photo) => number> = {
  uploaded: (a, b) => b.uploaded_at.localeCompare(a.uploaded_at),
  newest: (a, b) => takenAt(b).localeCompare(takenAt(a)),
  oldest: (a, b) => takenAt(a).localeCompare(takenAt(b)),
  // A photo without a place comes last.
  place: (a, b) =>
    Number(a.place === null) - Number(b.place === null) ||
    (a.place ?? '').localeCompare(b.place ?? ''),
}

// The "lead bird": the first detection that is not REJECTED.
function summaryOf(photo: Photo): PhotoSummary {
  const live = photo.detections.filter((d) => d.review_status !== 'REJECTED')
  const lead = live[0]
  const name = lead ? (lead.confirmed?.common_name ?? lead.top[0].common_name) : null
  return {
    id: photo.id,
    original_name: photo.original_name,
    uploaded_at: photo.uploaded_at,
    taken_at: photo.taken_at,
    place: photo.place,
    width: photo.width,
    height: photo.height,
    status: photo.status,
    bird_count: live.length,
    common_name: name,
    species_id: lead ? (lead.confirmed_species ?? lead.species_id) : null,
    colors: lead ? (lead.confirmed?.colors ?? lead.top[0].colors) : null,
    review_status: lead ? lead.review_status : null,
    birds: tagsOf(photo),
  }
}

function matchesShow(photo: Photo, show: string): boolean {
  const states = photo.detections.map((d) => d.review_status)
  if (show === 'review') return tagsOf(photo).some(isUnsure)
  if (show === 'spotted') return tagsOf(photo).some((bird) => !isUnsure(bird))
  if (show === 'nobird')
    return photo.status === 'CLASSIFIED' && states.every((s) => s === 'REJECTED')
  return true
}

// What the "model" finds, chosen from the file name like the model service's fake predictor.
function detectionsFor(name: string, photoId: number): Detection[] {
  const next = () => state.nextDetectionId++
  if (name.includes('empty')) return []
  if (name.includes('multi')) {
    return [
      makeDetection(next(), photoId, 'turdus_migratorius', 0.94, BOXES[0]),
      makeDetection(next(), photoId, 'cyanocitta_cristata', 0.71, BOXES[1], true),
      makeDetection(next(), photoId, 'cardinalis_cardinalis', 0.97, BOXES[2]),
    ]
  }
  return [makeDetection(next(), photoId, 'turdus_migratorius', 0.94, BOXES[0])]
}

// Adds, replaces or removes the one photo sighting linked to a detection: a bird counts once
// the model was sure about it or the user chose its name.
function syncSighting(photo: Photo, detection: Detection) {
  const data = userData(currentUserId())
  data.sightings = data.sightings.filter((s) => s.detectionId !== detection.id)
  const tag = tagOf(detection)
  if (tag.species_id && tag.review_status !== 'REJECTED' && !isUnsure(tag)) {
    data.sightings.push({
      id: state.nextSightingId++,
      speciesId: tag.species_id,
      kind: 'photo',
      at: photo.taken_at ? `${photo.taken_at}Z` : photo.uploaded_at,
      detectionId: detection.id,
    })
  }
}

function image(request: Request, id: string, width: number, height: number) {
  const failed = check(request)
  if (failed) return failed
  const photo = findPhoto(id)
  if (!photo) return problem(404, NO_PHOTO)
  return new HttpResponse(placeholderSvg(photo.original_name, width, height), {
    headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'private, max-age=3600' },
  })
}

export const photoHandlers = [
  http.post('/api/photos', async ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const form = await request.formData()
    const file = form.get('file')
    // Not `instanceof File`: in tests the File class differs between jsdom and Node.
    if (typeof file !== 'object' || file === null || !('name' in file))
      return problem(400, 'The upload needs a "file" part.')
    if (file.size > 20 * 1024 * 1024) return problem(413, 'That file is larger than 20 MB.')
    if (file.type !== 'image/jpeg' && file.type !== 'image/png') {
      return problem(415, 'Only JPEG and PNG photos can be identified.')
    }
    const twin = userData(currentUserId()).photos.find((p) => p.original_name === file.name)
    if (twin && form.get('keep_duplicate') !== 'true') {
      return problem(409, 'You already have this photo.', undefined, { photo_id: twin.id })
    }
    await delay(mockSettings.uploadDelayMs)
    const id = state.nextPhotoId++
    const failedRun = file.name.includes('fail')
    const photo: Photo = {
      id,
      original_name: file.name,
      uploaded_at: new Date().toISOString(),
      taken_at: null,
      camera: null,
      place: (form.get('place') as string | null) || null,
      width: 4000,
      height: 3000,
      status: failedRun ? 'FAILED' : 'CLASSIFIED',
      model_version: failedRun ? null : 'mock',
      detections: failedRun ? [] : detectionsFor(file.name, id),
    }
    userData(currentUserId()).photos.unshift(photo)
    photo.detections.forEach((detection) => syncSighting(photo, detection))
    return HttpResponse.json(photo, { status: 201 })
  }),

  http.get('/api/photos', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const url = new URL(request.url)
    const paging = readPaging(url)
    const show = url.searchParams.get('show') ?? 'all'
    const order = ORDER[url.searchParams.get('sort') ?? 'uploaded']
    if (!paging || !order || !['all', 'review', 'spotted', 'nobird'].includes(show)) {
      return problem(400, 'The show, sort, limit or cursor is not valid.')
    }
    const species = url.searchParams.get('species')
    const q = url.searchParams.get('q') ?? ''
    const matches = userData(currentUserId())
      .photos.filter((p) => matchesShow(p, show))
      .filter((p) => !species || tagsOf(p).some((bird) => bird.species_id === species))
      .filter((p) => !q || matchesText(p, q))
      .sort(order)
      .map(summaryOf)
    const page = Number(url.searchParams.get('page') ?? 1)
    const offset = paging.offset || (page - 1) * paging.limit
    return HttpResponse.json(pageOf(matches, paging.limit, offset))
  }),

  http.get('/api/photos/counts', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const { photos } = userData(currentUserId())
    const count = (show: string) => photos.filter((photo) => matchesShow(photo, show)).length
    const counts: PhotoCounts = {
      all: photos.length,
      review: count('review'),
      spotted: count('spotted'),
      nobird: count('nobird'),
      birds: photos.flatMap(tagsOf).filter(isUnsure).length,
    }
    return HttpResponse.json(counts)
  }),

  http.get('/api/detections/waiting', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const items: ReviewItem[] = userData(currentUserId()).photos.flatMap((photo) =>
      photo.detections
        .filter((d) => d.needs_review && d.review_status === 'UNREVIEWED')
        .map((detection) => ({
          detection,
          crop: detection.box,
          original_name: photo.original_name,
          width: photo.width,
          height: photo.height,
          taken_at: photo.taken_at,
          place: photo.place,
        })),
    )
    return HttpResponse.json({ items, total: items.length, next_cursor: null })
  }),

  // Before /api/photos/:id, which would take "species" for an id.
  http.get('/api/photos/species', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const found = new Map<string, PhotoSpecies>()
    for (const photo of userData(currentUserId()).photos) {
      const birds = new Map(tagsOf(photo).map((bird) => [bird.species_id, bird]))
      for (const [id, { name, colors }] of birds) {
        if (id === null) continue
        const row = found.get(id) ?? { species_id: id, name, colors, photo_count: 0 }
        found.set(id, { ...row, photo_count: row.photo_count + 1 })
      }
    }
    const items = [...found.values()].sort((a, b) => a.name.localeCompare(b.name))
    return HttpResponse.json({ items })
  }),

  http.get('/api/places', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const q = (new URL(request.url).searchParams.get('q') ?? '').toLowerCase()
    const items = q ? PLACES.filter((place) => place.name.toLowerCase().startsWith(q)) : []
    return HttpResponse.json({ items })
  }),

  http.patch('/api/photos/:id', async ({ request, params }) => {
    const failed = check(request)
    if (failed) return failed
    const photo = findPhoto(String(params.id))
    if (!photo) return problem(404, NO_PHOTO)
    const { place } = (await request.json()) as { place: string | null }
    if (place && !PLACES.some((known) => known.name === place)) {
      return problem(400, "We don't know that place. Choose one from the list.")
    }
    photo.place = place
    return HttpResponse.json(photo)
  }),

  http.get('/api/photos/:id/file', ({ request, params }) =>
    image(request, String(params.id), 800, 600),
  ),
  http.get('/api/photos/:id/thumb', ({ request, params }) =>
    image(request, String(params.id), 400, 300),
  ),

  http.get('/api/photos/:id', ({ request, params }) => {
    const failed = check(request)
    if (failed) return failed
    const photo = findPhoto(String(params.id))
    return photo ? HttpResponse.json(photo) : problem(404, NO_PHOTO)
  }),

  http.post('/api/photos/:id/classify', async ({ request, params }) => {
    const failed = check(request)
    if (failed) return failed
    const photo = findPhoto(String(params.id))
    if (!photo) return problem(404, NO_PHOTO)
    if (photo.status !== 'FAILED') return problem(409, 'This photo has already been identified.')
    await delay(mockSettings.uploadDelayMs)
    photo.status = 'CLASSIFIED'
    photo.model_version = 'mock'
    photo.detections = detectionsFor(photo.original_name.replace('fail', ''), photo.id)
    photo.detections.forEach((detection) => syncSighting(photo, detection))
    return HttpResponse.json(photo)
  }),

  http.post('/api/photos/known', async ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const { sha256 } = (await request.json()) as { sha256: string[] }
    const items = userData(currentUserId()).photos.flatMap((photo) => {
      const hash = hashOf(photo)
      return sha256.includes(hash)
        ? [{ sha256: hash, id: photo.id, linked: photo.linked_sha256 != null }]
        : []
    })
    return HttpResponse.json({ items })
  }),

  http.post('/api/photos/:id/link', async ({ request, params }) => {
    const failed = check(request)
    if (failed) return failed
    const photo = findPhoto(String(params.id))
    if (!photo) return problem(404, NO_PHOTO)
    const { sha256 } = (await request.json()) as { sha256: string }
    if (sha256 !== hashOf(photo) || photo.status !== 'CLASSIFIED') {
      return problem(409, 'That is not the same photo.')
    }
    photo.linked_sha256 = sha256
    return HttpResponse.json(photo)
  }),

  http.delete('/api/photos/:id', ({ request, params }) => {
    const failed = check(request)
    if (failed) return failed
    const photo = findPhoto(String(params.id))
    if (!photo) return problem(404, NO_PHOTO)
    const data = userData(currentUserId())
    const ids = photo.detections.map((d) => d.id)
    data.photos = data.photos.filter((p) => p.id !== photo.id)
    data.sightings = data.sightings.filter(
      (s) => s.detectionId === null || !ids.includes(s.detectionId),
    )
    return new HttpResponse(null, { status: 204 })
  }),

  http.patch('/api/detections/:id', async ({ request, params }) => {
    const failed = check(request)
    if (failed) return failed
    const photos = userData(currentUserId()).photos
    const photo = photos.find((p) => p.detections.some((d) => String(d.id) === String(params.id)))
    const detection = photo?.detections.find((d) => String(d.id) === String(params.id))
    if (!photo || !detection) return problem(404, "We couldn't find that bird on your photo.")

    const body = (await request.json()) as { action?: string; species?: string }
    if (body.action === 'confirm') {
      if (!detection.species_id) return problem(400, 'The best guess is not in the species list.')
      detection.review_status = 'CONFIRMED'
      detection.confirmed_species = detection.species_id
      detection.confirmed = confirmedOf(detection.species_id)
    } else if (body.action === 'correct') {
      if (!body.species || !findBird(body.species)) {
        return problem(400, 'Some fields are not valid.', [
          { field: 'species', message: 'unknown species' },
        ])
      }
      detection.review_status = body.species === detection.species_id ? 'CONFIRMED' : 'CORRECTED'
      detection.confirmed_species = body.species
      detection.confirmed = confirmedOf(body.species)
    } else if (body.action === 'reject' || body.action === 'undo') {
      detection.review_status = body.action === 'reject' ? 'REJECTED' : 'UNREVIEWED'
      detection.confirmed_species = null
      detection.confirmed = null
    } else {
      return problem(400, 'The action must be confirm, correct, reject or undo.')
    }
    syncSighting(photo, detection)
    return HttpResponse.json(detection)
  }),
]
