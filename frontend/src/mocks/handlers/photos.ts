import { delay, http, HttpResponse } from 'msw'
import type { Detection, Photo, PhotoSummary } from '../../types/api'
import { findBird } from '../fixtures/birds'
import { placeholderSvg } from '../placeholderImage'
import { BOXES, confirmedOf, makeDetection } from '../seed'
import { mockSettings, state, userData } from '../state'
import { check, currentUserId, pageOf, problem, readPaging } from './helpers'

const NO_PHOTO = "We couldn't find that photo."

function findPhoto(id: string): Photo | undefined {
  return userData(currentUserId()).photos.find((p) => String(p.id) === id)
}

// The "lead bird" of API.md 4.1: the first detection that is not REJECTED.
function summaryOf(photo: Photo): PhotoSummary {
  const live = photo.detections.filter((d) => d.review_status !== 'REJECTED')
  const lead = live[0]
  const name = lead ? (lead.confirmed?.common_name ?? lead.top[0].common_name) : null
  return {
    id: photo.id,
    original_name: photo.original_name,
    uploaded_at: photo.uploaded_at,
    status: photo.status,
    bird_count: live.length,
    common_name: name,
    species_id: lead ? (lead.confirmed_species ?? lead.species_id) : null,
    colors: lead ? (lead.confirmed?.colors ?? lead.top[0].colors) : null,
    review_status: lead ? lead.review_status : null,
  }
}

function matchesShow(photo: Photo, show: string): boolean {
  const states = photo.detections.map((d) => d.review_status)
  if (show === 'review') return states.includes('UNREVIEWED')
  if (show === 'spotted') return states.some((s) => s === 'CONFIRMED' || s === 'CORRECTED')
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

// Adds, replaces or removes the one photo sighting linked to a detection.
function syncSighting(photo: Photo, detection: Detection) {
  const data = userData(currentUserId())
  data.sightings = data.sightings.filter((s) => s.detectionId !== detection.id)
  if (detection.confirmed_species) {
    data.sightings.push({
      id: state.nextSightingId++,
      speciesId: detection.confirmed_species,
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
    await delay(mockSettings.uploadDelayMs)
    const id = state.nextPhotoId++
    const failedRun = file.name.includes('fail')
    const photo: Photo = {
      id,
      original_name: file.name,
      uploaded_at: new Date().toISOString(),
      taken_at: null,
      camera: null,
      width: 4000,
      height: 3000,
      status: failedRun ? 'FAILED' : 'CLASSIFIED',
      model_version: failedRun ? null : 'mock',
      detections: failedRun ? [] : detectionsFor(file.name, id),
    }
    userData(currentUserId()).photos.unshift(photo)
    return HttpResponse.json(photo, { status: 201 })
  }),

  http.get('/api/photos', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const url = new URL(request.url)
    const paging = readPaging(url)
    const show = url.searchParams.get('show') ?? 'all'
    if (!paging || !['all', 'review', 'spotted', 'nobird'].includes(show)) {
      return problem(400, 'The show, limit or cursor is not valid.')
    }
    const species = url.searchParams.get('species')
    const matches = userData(currentUserId())
      .photos.filter((p) => matchesShow(p, show))
      .filter((p) => !species || p.detections.some((d) => d.confirmed_species === species))
      .sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at))
      .map(summaryOf)
    return HttpResponse.json(pageOf(matches, paging.limit, paging.offset))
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
