// Where a photo comes from: a file the user chose, or one that stays in a photo folder.

import { ApiError } from '../api/http'
import {
  changePhotoPlace,
  fetchPhoto,
  linkPhoto,
  photoFileUrl,
  sendOriginal,
  uploadPhoto,
  type UploadOptions,
} from '../api/photos'
import type { Photo } from '../types/api'
import { getDesktop, originalUrl, type FolderPhoto } from './desktop'
import { addSkippedPhoto } from './storage'

export type PhotoSource = File | FolderPhoto

async function readOriginal(photo: FolderPhoto, signal?: AbortSignal): Promise<File> {
  const response = await fetch(originalUrl(photo.sha256), { signal })
  if (!response.ok) throw new ApiError(404, "The photo isn't in your folder any more.")
  const blob = await response.blob()
  return new File([blob], photo.name, { type: blob.type, lastModified: photo.lastModified })
}

// Has a photo identified. One from a folder is sent for that, and stays only in the folder.
export async function identifyPhoto(
  source: PhotoSource,
  signal?: AbortSignal,
  options?: UploadOptions,
): Promise<Photo> {
  if (!('sha256' in source)) return uploadPhoto(source, signal, options)
  const original = await readOriginal(source, signal)
  const photo = await uploadPhoto(original, signal, options).catch((error: unknown) => {
    // The user has this shot from another file. Remember it, or the folder offers it every time.
    if (error instanceof ApiError && error.photoId !== null) addSkippedPhoto(source.sha256)
    throw error
  })
  if (photo.status !== 'CLASSIFIED') return photo // the app needs its copy to try again
  // If this fails, the photo is there all the same, and the folder card offers it again.
  return linkPhoto(photo.id, source.sha256).catch(() => photo)
}

// Changes the place. The model then looks again, for which a linked photo lends its original.
export async function changePlaceOf(id: number | string, place: string | null): Promise<Photo> {
  const { linked_sha256: sha256, detections, original_name: name } = await fetchPhoto(id)
  const looksAgain = detections.every((bird) => bird.review_status === 'UNREVIEWED')
  if (!sha256 || !looksAgain || !getDesktop()) return changePhotoPlace(id, place)
  const original = await readOriginal({ sha256, name, size: 0, lastModified: 0 }).catch(() => null)
  if (!original) return changePhotoPlace(id, place)
  await sendOriginal(id, original)
  const link = (otherwise?: Photo) => linkPhoto(id, sha256).catch(() => otherwise)
  try {
    const changed = await changePhotoPlace(id, place)
    return (await link(changed)) ?? changed
  } catch (error) {
    await link()
    throw error
  }
}

export type PictureSource = {
  src: string
  fallback?: string // shown when `src` cannot be read
  reduced?: boolean // `src` is only a preview
}

// The best version of a photo for the large viewer.
export function largestPicture(id: number, linkedSha256: string | null): PictureSource {
  const file = photoFileUrl(id)
  if (!linkedSha256) return { src: file }
  if (!getDesktop()) return { src: file, reduced: true }
  return { src: originalUrl(linkedSha256), fallback: file }
}
