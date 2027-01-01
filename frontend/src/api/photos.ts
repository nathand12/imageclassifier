// Photo endpoints.

import type {
  Detection,
  GroupUndo,
  KnownPhoto,
  Page,
  Photo,
  PhotoCounts,
  PhotoGroup,
  PhotoListResponse,
  PhotoShow,
  PhotoSort,
  PhotoSpecies,
  PhotoSummary,
  Place,
  ReviewAction,
  ReviewCounts,
  ReviewDay,
  ReviewItem,
  ReviewList,
  UploadBatch,
  ReviewRequest,
} from '../types/api'
import type { Period } from '../lib/uploadTime'
import { apiUrl, request, uploadFile } from './http'

// POST /api/photos (multipart, field "file"). Waits for the model.
// Even when the model is down this answers 201 with status "FAILED".
// A photo the user already has answers 409 with its id, unless `keepDuplicate` is set.
export function uploadPhoto(
  file: File,
  signal?: AbortSignal,
  options: UploadOptions = {},
): Promise<Photo> {
  const extra: Record<string, string> = {}
  if (options.place) extra.place = options.place
  if (options.keepDuplicate) extra.keep_duplicate = 'true'
  return uploadFile<Photo>('/api/photos', 'file', file, signal, extra)
}

export type UploadOptions = {
  place?: string | null // a name from searchPlaces; the photo's own GPS position wins over it
  keepDuplicate?: boolean
}

// GET /api/photos/{id}
export function fetchPhoto(id: number | string, signal?: AbortSignal): Promise<Photo> {
  return request<Photo>(`/api/photos/${id}`, { signal })
}

const MOST_AT_ONCE = 200

export type PhotoSearch = {
  show?: PhotoShow // default "all"
  species?: string | null // keep photos with a bird tagged as this species id
  q?: string // a species, scientific name, place or file name
  sort?: PhotoSort // default "uploaded"
  grouped?: boolean // photos taken together (a group) are one item: the clearest of them
  limit?: number // default 24, at most 200
  page?: number // 1 is the first
  uploaded?: Period | null // only photos uploaded then
}

// GET /api/photos?show=&species=&q=&sort=&grouped=&uploaded_from=&uploaded_to=&limit=&page=
export function listPhotos(
  search: PhotoSearch = {},
  signal?: AbortSignal,
): Promise<PhotoListResponse> {
  return request<PhotoListResponse>('/api/photos', {
    query: {
      show: search.show,
      species: search.species,
      q: search.q,
      sort: search.sort,
      grouped: search.grouped ? 'true' : null,
      uploaded_from: search.uploaded?.from,
      uploaded_to: search.uploaded?.to,
      limit: search.limit,
      page: search.page,
    },
    signal,
  })
}

// Every photo that a search finds, whatever page it is on.
export async function listAllPhotos(search: PhotoSearch): Promise<PhotoSummary[]> {
  const found = new Map<number, PhotoSummary>()
  for (let page = 1, pages = 1; page <= pages; page++) {
    const { items, total } = await listPhotos({ ...search, page, limit: MOST_AT_ONCE })
    for (const photo of items) found.set(photo.id, photo)
    pages = Math.ceil(total / MOST_AT_ONCE)
  }
  return [...found.values()]
}

// GET /api/photos/uploads?zone=. When the photos were uploaded, newest first.
export function listUploads(signal?: AbortSignal): Promise<UploadBatch[]> {
  return request<{ items: UploadBatch[] }>('/api/photos/uploads', {
    query: { zone: timeZone() },
    signal,
  }).then((r) => r.items)
}

// GET /api/photos/limits. How many photos this computer can identify at once right now.
export function fetchPhotosAtOnce(): Promise<number> {
  return request<{ photos_at_once: number }>('/api/photos/limits').then((r) => r.photos_at_once)
}

// GET /api/photos/counts. Photos of a group count as one.
export function fetchPhotoCounts(signal?: AbortSignal): Promise<PhotoCounts> {
  return request<PhotoCounts>('/api/photos/counts', { signal })
}

// The server keeps the reasons apart; the page shows them in one tab.
const DISCARDED = ['discarded', 'too_blurry', 'not_a_bird'] as const

// GET /api/detections/waiting?list=. The birds of one tab of the review page. With `day`
// ("2026-12-31"), only birds on photos that were identified on that day.
export async function listReviewBirds(
  list: ReviewList,
  day: string | null,
  signal?: AbortSignal,
): Promise<Page<ReviewItem>> {
  const pages = await Promise.all(
    (list === 'discarded' ? DISCARDED : [list]).map((each) =>
      request<Page<ReviewItem>>('/api/detections/waiting', {
        query: { limit: 500, list: each, day, zone: day ? timeZone() : undefined },
        signal,
      }),
    ),
  )
  return {
    items: pages.flatMap((page) => page.items),
    total: pages.reduce((sum, page) => sum + page.total, 0),
    next_cursor: null,
  }
}

// GET /api/detections/waiting/days?zone=. The days the birds to review were identified, newest first.
export function listReviewDays(signal?: AbortSignal): Promise<ReviewDay[]> {
  return request<{ items: ReviewDay[] }>('/api/detections/waiting/days', {
    query: { zone: timeZone() },
    signal,
  }).then((r) => r.items)
}

// GET /api/detections/counts. How many birds each tab has.
export async function fetchReviewCounts(signal?: AbortSignal): Promise<ReviewCounts> {
  const counts = await request<ReviewCounts & Record<(typeof DISCARDED)[number], number>>(
    '/api/detections/counts',
    { signal },
  )
  return { ...counts, discarded: DISCARDED.reduce((sum, each) => sum + counts[each], 0) }
}

// The backend stores moments; which day that was depends on where the user is.
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

// GET /api/photos/species. The species on the user's photos, A to Z.
export function listPhotoSpecies(signal?: AbortSignal): Promise<PhotoSpecies[]> {
  return request<{ items: PhotoSpecies[] }>('/api/photos/species', { signal }).then((r) => r.items)
}

// GET /api/places?q=. Towns whose name starts with the text.
export function searchPlaces(q: string, signal?: AbortSignal): Promise<Place[]> {
  return request<{ items: Place[] }>('/api/places', { query: { q }, signal }).then((r) => r.items)
}

// PATCH /api/photos/{id}. The model looks again at the new place, unless a bird was reviewed.
export function changePhotoPlace(id: number | string, place: string | null): Promise<Photo> {
  return request<Photo>(`/api/photos/${id}`, { method: 'PATCH', body: { place } })
}

// PATCH /api/detections/{id}. `species` is needed only for "correct". `also`: the same bird on other
// photos of its group, which get the same answer.
export function reviewDetection(
  detectionId: number,
  action: ReviewAction,
  species?: string,
  also?: number[],
): Promise<Detection> {
  const body: ReviewRequest = { action }
  if (species !== undefined) body.species = species
  if (also?.length) body.also = also
  return request<Detection>(`/api/detections/${detectionId}`, { method: 'PATCH', body })
}

// POST /api/photos/{id}/classify. Only for a FAILED photo (409 otherwise).
export function reclassifyPhoto(id: number | string): Promise<Photo> {
  return request<Photo>(`/api/photos/${id}/classify`, { method: 'POST' })
}

const KNOWN_AT_ONCE = 2000

// POST /api/photos/known. Which of these files (by content) the user already has.
export async function knownPhotos(hashes: string[]): Promise<KnownPhoto[]> {
  const known: KnownPhoto[] = []
  for (let i = 0; i < hashes.length; i += KNOWN_AT_ONCE) {
    const body = { sha256: hashes.slice(i, i + KNOWN_AT_ONCE) }
    const { items } = await request<{ items: KnownPhoto[] }>('/api/photos/known', {
      method: 'POST',
      body,
    })
    known.push(...items)
  }
  return known
}

// POST /api/photos/{id}/link. The app deletes its copy, because the user has the same file.
export function linkPhoto(id: number | string, sha256: string): Promise<Photo> {
  return request<Photo>(`/api/photos/${id}/link`, { method: 'POST', body: { sha256 } })
}

// POST /api/photos/{id}/original. Gives the app a full copy of a linked photo again.
export function sendOriginal(id: number | string, file: File): Promise<Photo> {
  return uploadFile<Photo>(`/api/photos/${id}/original`, 'file', file)
}

// DELETE /api/photos/{id}. Answers 204.
export function deletePhoto(id: number | string): Promise<void> {
  return request<void>(`/api/photos/${id}`, { method: 'DELETE' })
}

// POST /api/photos/current. These photos as they are now: a later photo of a burst can name a bird
// on an earlier one.
export function currentPhotos(ids: number[]): Promise<Photo[]> {
  const body = { photo_ids: ids }
  return request<{ items: Photo[] }>('/api/photos/current', { method: 'POST', body }).then(
    (r) => r.items,
  )
}

// POST /api/photos/group. The photos belong together: each bird on them counts once. `species` names
// the bird on all of them; null leaves their names. The groups they were in come along, unless
// `exact` is set: then the group is just these photos.
export function groupPhotos(
  ids: number[],
  species: string | null,
  exact = false,
): Promise<GroupUndo> {
  const body = { photo_ids: ids, species, exact }
  return request<GroupUndo>('/api/photos/group', { method: 'POST', body })
}

// POST /api/photos/ungroup. Takes the photos out of their groups.
export function ungroupPhotos(ids: number[]): Promise<GroupUndo> {
  return request<GroupUndo>('/api/photos/ungroup', { method: 'POST', body: { photo_ids: ids } })
}

// POST /api/photos/groups/refuse. They stay apart, and are not suggested again.
export function refuseGroup(ids: number[]): Promise<GroupUndo> {
  return request<GroupUndo>('/api/photos/groups/refuse', {
    method: 'POST',
    body: { photo_ids: ids },
  })
}

// POST /api/photos/groups/restore. Takes back one of the changes above.
export function restoreGroups(before: GroupUndo): Promise<void> {
  return request<void>('/api/photos/groups/restore', { method: 'POST', body: before })
}

type GroupSearch = { page: number; limit: number; group?: number | null } // group: only this one

// GET /api/photos/groups. First the ones where a photo has its name from another one, then newest first.
export function listGroups(search: GroupSearch, signal?: AbortSignal): Promise<Page<PhotoGroup>> {
  return request<Page<PhotoGroup>>('/api/photos/groups', { query: search, signal })
}

// GET /api/photos/groups/suggested. Photos that may show the same bird, newest first.
export function listSuggestedGroups(
  limit: number,
  signal?: AbortSignal,
): Promise<Page<PhotoGroup>> {
  return request<Page<PhotoGroup>>('/api/photos/groups/suggested', { query: { limit }, signal })
}

// GET /api/photos/groups/{id}/around. Photos taken just before and after a group.
export function listPhotosAround(group: number, signal?: AbortSignal): Promise<PhotoSummary[]> {
  return request<{ items: PhotoSummary[] }>(`/api/photos/groups/${group}/around`, { signal }).then(
    (r) => r.items,
  )
}

// Addresses for <img src>. The browser sends the session cookie by itself.
export function photoFileUrl(id: number | string): string {
  return apiUrl(`/api/photos/${id}/file`)
}

// The bird and its surroundings, cut from the original photo.
export function birdCropUrl(detectionId: number): string {
  return apiUrl(`/api/detections/${detectionId}/crop`)
}

// A JPEG, at most 400 px on its long side.
export function photoThumbUrl(id: number | string): string {
  return apiUrl(`/api/photos/${id}/thumb`)
}
