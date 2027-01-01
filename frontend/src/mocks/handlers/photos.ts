import { delay, http, HttpResponse } from 'msw'
import type {
  BirdTag,
  Detection,
  GroupUndo,
  Photo,
  PhotoCounts,
  PhotoGroup,
  PhotoSpecies,
  PhotoSummary,
  ReviewCounts,
  ReviewItem,
  ReviewList,
  ReviewStatus,
} from '../../types/api'
import { findBird } from '../fixtures/birds'
import { dayOf } from '../../lib/format'
import { birdsOn } from '../../lib/groupNames'
import { placeholderSvg } from '../placeholderImage'
import { BOXES, PLACES, confirmedOf, makeDetection } from '../seed'
import { mockSettings, state, userData } from '../state'
import { check, currentUserId, pageOf, problem, readPaging } from './helpers'

const NO_PHOTO = "We couldn't find that photo."

function findPhoto(id: string): Photo | undefined {
  return userData(currentUserId()).photos.find((p) => String(p.id) === id)
}

// The answers that leave a bird without a name.
const CLEARED: Record<string, ReviewStatus> = {
  reject: 'REJECTED',
  blurry: 'TOO_BLURRY',
  discard: 'UNRELIABLE',
  no: 'UNREVIEWED',
  not_sure: 'UNREVIEWED',
  undo: 'UNREVIEWED',
}

// The model was unsure, or the user is.
const unsureOf = (d: Detection) => d.needs_review || !!d.not_sure || !!d.wrong_species
const isOpen = (d: Detection) => unsureOf(d) && d.review_status === 'UNREVIEWED'

// Set aside by the user: without a name, and counted nowhere.
const isSetAside = ({ review_status: status }: { review_status: ReviewStatus }) =>
  ['REJECTED', 'TOO_BLURRY', 'UNRELIABLE'].includes(status)

const matesOf = (id: number) =>
  userData(currentUserId()).photos.filter(
    (photo) => photo.id !== id && groupOf(photo.id).includes(id),
  )

// The name of an unsure bird from a sure photo of its group. The real backend compares what the
// birds look like; here the first guess has to be the same.
function groupNameOf(detection: Detection) {
  if (!isOpen(detection)) return null
  const sure = matesOf(detection.photo_id)
    .flatMap((photo) => photo.detections)
    .some(
      (d) =>
        !isOpen(d) &&
        !isSetAside(d) &&
        (d.confirmed_species ?? d.species_id) === detection.species_id,
    )
  if (detection.species_id === detection.wrong_species) return null
  return sure && detection.species_id ? confirmedOf(detection.species_id) : null
}

const withGroup = (photo: Photo): Photo => ({
  ...photo,
  detections: photo.detections.map((d) => ({ ...d, from_group: groupNameOf(d) })),
  group_id: userData(currentUserId()).groups.get(photo.id) ?? null,
  group_size: groupOf(photo.id).length,
})

// The species a bird is tagged as: the user's choice, else the best guess.
function tagOf(detection: Detection): BirdTag {
  return {
    detection_id: detection.id,
    species_id: detection.confirmed_species ?? detection.species_id,
    name: detection.confirmed?.common_name ?? detection.top[0].common_name,
    box: detection.box,
    colors: detection.confirmed?.colors ?? detection.top[0].colors,
    review_status: detection.review_status,
    needs_review: unsureOf(detection),
    from_group: groupNameOf(detection) !== null,
  }
}

// The mock does not read files: the name stands in for the content.
const hashOf = (photo: Photo) => `sha-${photo.original_name}`

function tagsOf(photo: Photo): BirdTag[] {
  return photo.detections.filter((d) => !isSetAside(d)).map(tagOf)
}

// The model was unsure and nobody looked at it yet.
const isUnsure = (bird: BirdTag) =>
  bird.needs_review && bird.review_status === 'UNREVIEWED' && !bird.from_group

// The list of the server that the bird is in; null when its group gives the name.
function listOf(d: Detection): ReviewList | 'too_blurry' | 'not_a_bird' | null {
  if (d.review_status === 'TOO_BLURRY') return 'too_blurry'
  if (d.review_status === 'REJECTED') return 'not_a_bird'
  if (d.review_status === 'UNRELIABLE') return 'discarded'
  if (d.review_status !== 'UNREVIEWED') return 'reviewed'
  if (!isOpen(d)) return 'automatic'
  if (groupNameOf(d)) return null
  if (d.not_sure) return 'not_sure'
  return d.wrong_species ? 'wrong_guess' : 'to_review'
}

const birdsIn = (photo: Photo, list: string) =>
  photo.detections.filter(
    (d) => listOf(d) === list && !sameWaiting(d).some((other) => other.id < d.id),
  )

// The same bird on the other photos of the group, where it waits too.
const sameWaiting = (detection: Detection) =>
  matesOf(detection.photo_id)
    .flatMap((photo) => photo.detections)
    .filter(
      (d) =>
        isOpen(d) &&
        isOpen(detection) &&
        listOf(d) === listOf(detection) &&
        d.species_id === detection.species_id,
    )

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

// The ids of the photos of its group, this one included.
function groupOf(id: number): number[] {
  const { groups, photos } = userData(currentUserId())
  const group = groups.get(id)
  if (group === undefined) return [id]
  return photos.map((photo) => photo.id).filter((other) => groups.get(other) === group)
}

// The "lead bird": the first detection that is not set aside.
function summaryOf(photo: Photo): PhotoSummary {
  const live = photo.detections.filter((d) => !isSetAside(d))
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
    too_blurry: photo.detections.filter((d) => d.review_status === 'TOO_BLURRY').length,
    group_id: userData(currentUserId()).groups.get(photo.id) ?? null,
    group_size: groupOf(photo.id).length,
  }
}

// How the photos are now, for an undo.
type Before = {
  photos: { id: number; group: number | null }[]
  birds: Detection[]
  refused: number[]
}

const beforeChange = (ids: number[], refused: number[] = []): Before => {
  const { groups, photos } = userData(currentUserId())
  return {
    photos: ids.map((id) => ({ id, group: groups.get(id) ?? null })),
    birds: photos
      .filter(({ id }) => ids.includes(id))
      .flatMap((p) => structuredClone(p.detections)),
    refused,
  }
}

// Answers a change, after the sightings of the photos were worked out again.
function changed(ids: number[], before: Before) {
  const data = userData(currentUserId())
  for (const id of [...data.groups.keys()]) if (groupOf(id).length < 2) data.groups.delete(id)
  for (const photo of data.photos.filter(({ id }) => ids.includes(id))) {
    photo.detections.forEach((detection) => syncSighting(photo, detection))
  }
  return HttpResponse.json(before as unknown as GroupUndo)
}

function toGroup(id: number, suggestion: boolean, ids: number[]): PhotoGroup {
  const photos = userData(currentUserId()).photos.filter((photo) => ids.includes(photo.id))
  return {
    id,
    suggestion,
    by_hand: !suggestion,
    photos: photos.sort((a, b) => takenAt(a).localeCompare(takenAt(b))).map(summaryOf),
  }
}

// One photo for each group: one that waits for the user, else the one the model saw best.
function oneOfEach(photos: Photo[]): Photo[] {
  const rank = (photo: Photo) =>
    (tagsOf(photo).some(isUnsure) ? 2 : 0) +
    Math.max(0, ...photo.detections.map((d) => d.top[0]?.confidence ?? 0))
  return photos.filter((photo) => {
    const mates = photos.filter((p) => p !== photo && groupOf(photo.id).includes(p.id))
    return mates.every((p) => rank(p) < rank(photo) || (rank(p) === rank(photo) && p.id > photo.id))
  })
}

function matchesShow(photo: Photo, show: string): boolean {
  if (show === 'review') return tagsOf(photo).some(isUnsure)
  if (show === 'spotted') return tagsOf(photo).some((bird) => !isUnsure(bird))
  if (show === 'nobird') return photo.status === 'CLASSIFIED' && photo.detections.every(isSetAside)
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
  if (tag.species_id && !isSetAside(tag) && !isUnsure(tag)) {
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
    const moment = (name: string) =>
      new Date(url.searchParams.get(name) ?? 0).toISOString().replace('.000Z', 'Z')
    const from = url.searchParams.has('uploaded_from') && moment('uploaded_from')
    const to = moment('uploaded_to')
    const found = userData(currentUserId())
      .photos.filter((p) => matchesShow(p, show))
      .filter((p) => !species || tagsOf(p).some((bird) => bird.species_id === species))
      .filter((p) => !q || matchesText(p, q))
      .filter((p) => !from || (p.uploaded_at >= from && p.uploaded_at < to))
    const cards = url.searchParams.get('grouped') === 'true' ? oneOfEach(found) : found
    const grouped = url.searchParams.get('grouped') === 'true'
    const all = userData(currentUserId()).photos
    const matches = cards.sort(order).map((photo) => {
      const mates = all.filter((p) => groupOf(photo.id).includes(p.id))
      const inGroup = grouped && mates.length > 1
      return { ...summaryOf(photo), group_birds: inGroup ? birdsOn(mates.map(summaryOf)) : null }
    })
    const page = Number(url.searchParams.get('page') ?? 1)
    const offset = paging.offset || (page - 1) * paging.limit
    return HttpResponse.json(pageOf(matches, paging.limit, offset))
  }),

  // Every photo is an upload of its own here.
  http.get('/api/photos/uploads', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const items = userData(currentUserId())
      .photos.map(({ uploaded_at: from }) => ({
        from,
        to: new Date(Date.parse(from) + 1000).toISOString(),
        photos: 1,
      }))
      .sort((a, b) => b.from.localeCompare(a.from))
    return HttpResponse.json({ items })
  }),

  http.get('/api/photos/limits', () => HttpResponse.json({ photos_at_once: 4 })),

  http.get('/api/photos/counts', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const { photos } = userData(currentUserId())
    const count = (show: string) =>
      oneOfEach(photos.filter((photo) => matchesShow(photo, show))).length
    const counts: PhotoCounts = {
      all: count('all'),
      review: count('review'),
      spotted: count('spotted'),
      nobird: count('nobird'),
      groups: new Set(userData(currentUserId()).groups.values()).size,
      suggestions: userData(currentUserId()).suggested.length,
    }
    return HttpResponse.json(counts)
  }),

  http.get('/api/detections/waiting', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const params = new URL(request.url).searchParams
    const day = params.get('day')
    const list = params.get('list') ?? 'to_review'
    const items: ReviewItem[] = userData(currentUserId())
      .photos.filter((photo) => !day || dayOf(new Date(photo.uploaded_at)) === day)
      .flatMap((photo) =>
        birdsIn(photo, list).map((detection) => ({
          detection: { ...detection, needs_review: unsureOf(detection) },
          crop: detection.box,
          original_name: photo.original_name,
          width: photo.width,
          height: photo.height,
          uploaded_at: photo.uploaded_at,
          taken_at: photo.taken_at,
          place: photo.place,
          photo_ids: [photo.id, ...sameWaiting(detection).map((d) => d.photo_id)],
          detection_ids: [detection.id, ...sameWaiting(detection).map((d) => d.id)],
        })),
      )
    return HttpResponse.json({ items, total: items.length, next_cursor: null })
  }),

  http.get('/api/detections/counts', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const { photos } = userData(currentUserId())
    const count = (list: string) => photos.flatMap((photo) => birdsIn(photo, list)).length
    return HttpResponse.json({
      to_review: count('to_review'),
      reviewed: count('reviewed'),
      wrong_guess: count('wrong_guess'),
      not_sure: count('not_sure'),
      discarded: count('discarded'),
      automatic: count('automatic'),
      too_blurry: count('too_blurry'),
      not_a_bird: count('not_a_bird'),
    } satisfies ReviewCounts & Record<string, number>)
  }),

  http.get('/api/detections/waiting/days', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const days = new Map<string, number>()
    for (const photo of userData(currentUserId()).photos) {
      const birds = birdsIn(photo, 'to_review').length
      const day = dayOf(new Date(photo.uploaded_at))
      if (birds > 0) days.set(day, (days.get(day) ?? 0) + birds)
    }
    const items = [...days].map(([day, birds]) => ({ day, birds }))
    items.sort((a, b) => b.day.localeCompare(a.day))
    return HttpResponse.json({ items })
  }),

  // Before /api/photos/:id, which would take "groups" and "species" for an id.
  http.get('/api/photos/groups', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const params = new URL(request.url).searchParams
    const only = params.get('group')
    const limit = Number(params.get('limit') ?? 24)
    const { groups } = userData(currentUserId())
    const ids = [...new Set(groups.values())].filter((id) => !only || String(id) === only)
    const items = ids.map((id) =>
      toGroup(
        id,
        false,
        [...groups].flatMap(([photo, group]) => (group === id ? photo : [])),
      ),
    )
    return HttpResponse.json(pageOf(items, limit, (Number(params.get('page') ?? 1) - 1) * limit))
  }),

  http.get('/api/photos/groups/suggested', ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const items = userData(currentUserId()).suggested.map((ids) => toGroup(ids[0], true, ids))
    return HttpResponse.json(pageOf(items, 24, 0))
  }),

  http.get('/api/photos/groups/:id/around', ({ request, params }) => {
    const failed = check(request)
    if (failed) return failed
    const { groups, photos } = userData(currentUserId())
    const others = photos.filter((photo) => groups.get(photo.id) !== Number(params.id))
    return HttpResponse.json({ items: others.map(summaryOf) })
  }),

  http.post('/api/photos/groups/refuse', async ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const { photo_ids: ids } = (await request.json()) as { photo_ids: number[] }
    const data = userData(currentUserId())
    data.suggested = data.suggested.filter((group) => !group.every((id) => ids.includes(id)))
    return changed([], beforeChange([], ids))
  }),

  http.post('/api/photos/groups/restore', async ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const before = (await request.json()) as Before
    const data = userData(currentUserId())
    for (const { id, group } of before.photos) {
      if (group === null) data.groups.delete(id)
      else data.groups.set(id, group)
      const photo = data.photos.find((p) => p.id === id)
      if (photo) photo.detections = before.birds.filter((d) => d.photo_id === id)
    }
    if (before.refused.length > 0) data.suggested.push(before.refused)
    changed(
      before.photos.map(({ id }) => id),
      before,
    )
    return new HttpResponse(null, { status: 204 })
  }),

  http.post('/api/photos/current', async ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const { photo_ids: ids } = (await request.json()) as { photo_ids: number[] }
    const items = userData(currentUserId()).photos.filter((photo) => ids.includes(photo.id))
    return HttpResponse.json({ items: items.map(withGroup) })
  }),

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
    return photo ? HttpResponse.json(withGroup(photo)) : problem(404, NO_PHOTO)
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

  http.post('/api/photos/group', async ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const body = (await request.json()) as {
      photo_ids: number[]
      species: string | null
      exact?: boolean
    }
    if (body.photo_ids.length < 2) return problem(400, 'Choose two or more photos.')
    const data = userData(currentUserId())
    const { groups, photos } = data
    const all = body.photo_ids.flatMap(groupOf)
    const ids = body.exact ? body.photo_ids : all
    const before = beforeChange(all)
    data.suggested = data.suggested.filter((group) => !group.some((id) => ids.includes(id)))
    const group = Math.max(0, ...groups.values()) + 1
    for (const id of ids) groups.set(id, group)
    for (const photo of photos.filter(({ id }) => ids.includes(id))) {
      const [bird, ...others] = photo.detections.filter((d) => !isSetAside(d))
      if (!body.species || !bird || others.length > 0) continue
      bird.review_status = body.species === bird.species_id ? 'CONFIRMED' : 'CORRECTED'
      bird.confirmed_species = body.species
      bird.confirmed = confirmedOf(body.species)
    }
    return changed(all, before)
  }),

  http.post('/api/photos/ungroup', async ({ request }) => {
    const failed = check(request)
    if (failed) return failed
    const { photo_ids: ids } = (await request.json()) as { photo_ids: number[] }
    const all = ids.flatMap(groupOf)
    const before = beforeChange(all)
    for (const id of ids) userData(currentUserId()).groups.delete(id)
    return changed(all, before)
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

    const body = (await request.json()) as {
      action?: string
      species?: string
      also?: number[]
    }
    const shown = body.species ?? detection.confirmed_species ?? detection.species_id
    const same = photos
      .flatMap((p) => p.detections)
      .filter((d) => body.also?.includes(d.id) && !d.confirmed_species)
    if (body.action === 'confirm' || body.action === 'correct') {
      detection.not_sure = false
      detection.wrong_species = null
      for (const d of same) if (d.wrong_species === shown) d.wrong_species = null
    }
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
    } else if (body.action && body.action in CLEARED) {
      for (const each of [detection, ...same]) {
        each.not_sure = body.action === 'not_sure'
        each.wrong_species = body.action === 'no' ? shown : null
        each.review_status = CLEARED[body.action]
        each.confirmed_species = null
        each.confirmed = null
      }
    } else {
      return problem(400, 'The action is not known.')
    }
    for (const each of [photo, ...matesOf(photo.id)]) {
      each.detections.forEach((d) => syncSighting(each, d))
    }
    return HttpResponse.json(detection)
  }),
]
