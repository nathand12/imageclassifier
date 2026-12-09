// Photo endpoints (API.md section 4).

import type {
  Detection,
  Photo,
  PhotoListResponse,
  PhotoShow,
  ReviewAction,
  ReviewRequest,
} from '../types/api'
import { apiUrl, request, uploadFile } from './http'

// POST /api/photos (multipart, field "file"). Waits for the model.
// Even when the model is down this answers 201 with status "FAILED".
export function uploadPhoto(file: File, signal?: AbortSignal): Promise<Photo> {
  return uploadFile<Photo>('/api/photos', 'file', file, signal)
}

// GET /api/photos/{id}
export function fetchPhoto(id: number | string, signal?: AbortSignal): Promise<Photo> {
  return request<Photo>(`/api/photos/${id}`, { signal })
}

export type PhotoSearch = {
  show?: PhotoShow // default "all"
  species?: string | null // keep photos with a confirmed bird of this species id
  limit?: number // default 24, at most 100
  cursor?: string | null
}

// GET /api/photos?show=&species=&limit=&cursor=. Newest upload first.
export function listPhotos(
  search: PhotoSearch = {},
  signal?: AbortSignal,
): Promise<PhotoListResponse> {
  return request<PhotoListResponse>('/api/photos', {
    query: {
      show: search.show,
      species: search.species,
      limit: search.limit,
      cursor: search.cursor,
    },
    signal,
  })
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

// DELETE /api/photos/{id}. Answers 204.
export function deletePhoto(id: number | string): Promise<void> {
  return request<void>(`/api/photos/${id}`, { method: 'DELETE' })
}

// Addresses for <img src>. The browser sends the session cookie by itself.
export function photoFileUrl(id: number | string): string {
  return apiUrl(`/api/photos/${id}/file`)
}

// A JPEG, at most 400 px on its long side.
export function photoThumbUrl(id: number | string): string {
  return apiUrl(`/api/photos/${id}/thumb`)
}
