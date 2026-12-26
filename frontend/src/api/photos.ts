// Photo endpoints.

import type {
  Detection,
  KnownPhoto,
  Page,
  Photo,
  PhotoCounts,
  PhotoListResponse,
  PhotoShow,
  PhotoSort,
  PhotoSpecies,
  Place,
  ReviewAction,
  ReviewItem,
  ReviewRequest,
} from '../types/api'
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

export type PhotoSearch = {
  show?: PhotoShow // default "all"
  species?: string | null // keep photos with a bird tagged as this species id
  q?: string // a species, scientific name, place or file name
  sort?: PhotoSort // default "uploaded"
  limit?: number // default 24, at most 100
  page?: number // 1 is the first
}

// GET /api/photos?show=&species=&q=&sort=&limit=&page=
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
      limit: search.limit,
      page: search.page,
    },
    signal,
  })
}

// GET /api/photos/counts
export function fetchPhotoCounts(signal?: AbortSignal): Promise<PhotoCounts> {
  return request<PhotoCounts>('/api/photos/counts', { signal })
}

// GET /api/detections/waiting. The birds the model was unsure about, newest photo first.
export function listWaitingBirds(signal?: AbortSignal): Promise<Page<ReviewItem>> {
  return request<Page<ReviewItem>>('/api/detections/waiting', { query: { limit: 500 }, signal })
}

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

// PATCH /api/detections/{id}. `species` is needed only for "correct".
export function reviewDetection(
  detectionId: number,
  action: ReviewAction,
  species?: string,
): Promise<Detection> {
  const body: ReviewRequest = species === undefined ? { action } : { action, species }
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
