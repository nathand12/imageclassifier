// Raw Photo / PhotoSummary (API) -> display types for the photo pages.

import type { Detection, Photo, PhotoSummary } from '../types/api'
import type {
  ConfidenceWord,
  DetectionView,
  GuessView,
  PhotoCardView,
  PhotoStatusWord,
  PhotoView,
} from '../types/view'
import { photoFileUrl, photoThumbUrl } from '../api/photos'
import { getBirdTheme } from './colors'

function toGuessView(guess: Detection['top'][number]): GuessView {
  return {
    label: guess.label,
    name: guess.common_name,
    scientificName: guess.scientific_name,
    speciesId: guess.species_id,
    percent: Math.round(guess.confidence * 100),
  }
}

// `index` is the position in the photo's detection list; the box number is index + 1.
export function toDetectionView(detection: Detection, index: number): DetectionView {
  const best = detection.top[0]
  // A confirmed (or corrected) species wins over the model's best guess.
  const confirmed = detection.confirmed
  const colors = confirmed?.colors ?? best?.colors ?? null
  const stateWord: ConfidenceWord = detection.needs_review ? 'Check this one' : 'Confident'

  return {
    id: detection.id,
    photoId: detection.photo_id,
    number: index + 1,
    box: detection.box,
    name: confirmed?.common_name ?? best?.common_name ?? 'Unknown bird',
    scientificName: confirmed?.scientific_name ?? best?.scientific_name ?? '',
    speciesId: detection.confirmed_species ?? detection.species_id,
    percent: best ? Math.round(best.confidence * 100) : 0,
    stateWord,
    needsReview: detection.needs_review,
    reviewStatus: detection.review_status,
    guesses: detection.top.map(toGuessView),
    theme: getBirdTheme(colors),
  }
}

export function toPhotoView(photo: Photo): PhotoView {
  return {
    id: photo.id,
    fileName: photo.original_name,
    uploadedAt: photo.uploaded_at,
    takenAt: photo.taken_at,
    camera: photo.camera,
    width: photo.width,
    height: photo.height,
    status: photo.status,
    failed: photo.status === 'FAILED',
    fileUrl: photoFileUrl(photo.id),
    thumbUrl: photoThumbUrl(photo.id),
    detections: photo.detections.map(toDetectionView),
  }
}

// The status word on a My photos card, in this order (API.md 4.1):
// 1 not CLASSIFIED -> "Didn't finish"; 2 no birds -> "No bird";
// 3 lead bird UNREVIEWED -> "Needs review"; 4 otherwise "Spotted".
export function getStatusWord(summary: PhotoSummary): PhotoStatusWord {
  if (summary.status !== 'CLASSIFIED') return "Didn't finish"
  if (summary.bird_count === 0) return 'No bird'
  if (summary.review_status === 'UNREVIEWED') return 'Needs review'
  return 'Spotted'
}

export function toPhotoCardView(summary: PhotoSummary): PhotoCardView {
  return {
    id: summary.id,
    fileName: summary.original_name,
    thumbUrl: photoThumbUrl(summary.id),
    dot: summary.colors ? getBirdTheme(summary.colors).pop : null,
    birdName: summary.common_name,
    uploadedAt: summary.uploaded_at,
    statusWord: getStatusWord(summary),
    moreCount: Math.max(0, summary.bird_count - 1),
  }
}
