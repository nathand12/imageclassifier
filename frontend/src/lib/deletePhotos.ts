// Deletes photos one after the other. Stops at the first that fails; one that is already gone is
// no failure.

import { ApiError } from '../api/http'
import { deletePhoto } from '../api/photos'
import type { PhotoSummary } from '../types/api'
import { addSkippedPhoto } from './storage'

export async function deletePhotos(
  photos: PhotoSummary[],
  onProgress?: (done: number) => void,
): Promise<{ deleted: number[]; error: unknown }> {
  const deleted: number[] = []
  for (const { id, linked_sha256: sha256 } of photos) {
    try {
      await deletePhoto(id)
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) return { deleted, error }
    }
    if (sha256) addSkippedPhoto(sha256) // it is still in the folder, but it is not new
    deleted.push(id)
    onProgress?.(deleted.length)
  }
  return { deleted, error: null }
}
