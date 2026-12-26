// Raw Photo / PhotoSummary (API) -> display types for the photo pages.

import type { BirdTag, Box, Detection, Photo, PhotoSummary } from '../types/api'
import type {
  ConfidenceWord,
  DetectionView,
  GuessView,
  PhotoCardView,
  PhotoStatusWord,
  PhotoView,
  SpeciesTag,
} from '../types/view'
import { photoFileUrl, photoThumbUrl } from '../api/photos'
import { getBirdTheme } from './colors'
import { toCreditedPhoto } from './toBirdView'

function toGuessView(guess: Detection['top'][number]): GuessView {
  return {
    label: guess.label,
    name: guess.common_name,
    scientificName: guess.scientific_name,
    speciesId: guess.species_id,
    percent: Math.round(guess.confidence * 100),
    photo: toCreditedPhoto(guess.photo),
  }
}

// `index` is the position in the photo's detection list; the box number is index + 1.
export function toDetectionView(detection: Detection, index: number): DetectionView {
  const best = detection.top[0]
  // A confirmed (or corrected) species wins over the model's best guess.
  const confirmed = detection.confirmed
  const colors = confirmed?.colors ?? best?.colors ?? null
  const stateWord: ConfidenceWord = detection.needs_review ? 'Check this one' : 'Confident'

  const speciesId = detection.confirmed_species ?? detection.species_id

  return {
    id: detection.id,
    photoId: detection.photo_id,
    number: index + 1,
    box: detection.box,
    name: confirmed?.common_name ?? best?.common_name ?? 'Unknown bird',
    scientificName: confirmed?.scientific_name ?? best?.scientific_name ?? '',
    speciesId,
    percent: best ? Math.round(best.confidence * 100) : 0,
    stateWord,
    needsReview: detection.needs_review,
    reviewStatus: detection.review_status,
    guesses: detection.top.map(toGuessView),
    theme: getBirdTheme(colors, speciesId),
  }
}

export function toPhotoView(photo: Photo): PhotoView {
  return {
    id: photo.id,
    linkedSha256: photo.linked_sha256 ?? null,
    fileName: photo.original_name,
    uploadedAt: photo.uploaded_at,
    takenAt: photo.taken_at,
    camera: photo.camera,
    place: photo.place,
    width: photo.width,
    height: photo.height,
    status: photo.status,
    failed: photo.status === 'FAILED',
    pending: photo.status === 'PENDING',
    fileUrl: photoFileUrl(photo.id),
    thumbUrl: photoThumbUrl(photo.id),
    detections: photo.detections.map(toDetectionView),
  }
}

// The status word on a My photos card, in this order: still working, not finished, no birds,
// a bird the model was unsure about and nobody looked at, and otherwise "Spotted".
export function getStatusWord(summary: PhotoSummary): PhotoStatusWord {
  if (summary.status === 'PENDING') return 'Identifying…'
  if (summary.status === 'FAILED') return "Didn't finish"
  if (summary.birds.length === 0) return 'No bird'
  const waiting = summary.birds.some((b) => b.needs_review && b.review_status === 'UNREVIEWED')
  return waiting ? 'Needs review' : 'Spotted'
}

// Each species once, in the order of the birds.
function toSpeciesTags(birds: BirdTag[]): SpeciesTag[] {
  const tags: SpeciesTag[] = []
  for (const bird of birds) {
    const tag = tags.find((t) => t.name === bird.name)
    if (tag) tag.count++
    else {
      const pop = getBirdTheme(bird.colors, bird.species_id).pop
      tags.push({ name: bird.name, count: 1, pop })
    }
  }
  return tags
}

export type BirdSearch = { species: string | null; q: string }

// The same clean-up as the backend's search: "Steller's Jays" finds "Steller's Jay".
function plain(text: string): string {
  const words = text
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  return words.length > 3 ? words.replace(/s$/, '') : words
}

// The birds on a photo that the user is looking for. None when the text matched something
// else, such as the place.
function findBirds(birds: BirdTag[], search: BirdSearch): BirdTag[] {
  if (search.species) return birds.filter((bird) => bird.species_id === search.species)
  const q = plain(search.q)
  return q ? birds.filter((bird) => plain(bird.name).includes(q)) : []
}

// The outline to draw on a card. A distant bird is only a few pixels there, so its outline is
// widened to a tenth of the photo: it frames the bird instead of covering it.
function outline(box: Box, width: number, height: number): Box {
  const least = Math.max(width, height) / 10
  const growX = Math.max(0, least - (box.x2 - box.x1)) / 2
  const growY = Math.max(0, least - (box.y2 - box.y1)) / 2
  return { x1: box.x1 - growX, y1: box.y1 - growY, x2: box.x2 + growX, y2: box.y2 + growY }
}

const NO_SEARCH: BirdSearch = { species: null, q: '' }

export function toPhotoCardView(summary: PhotoSummary, search = NO_SEARCH): PhotoCardView {
  const found = findBirds(summary.birds, search)
  return {
    id: summary.id,
    fileName: summary.original_name,
    thumbUrl: photoThumbUrl(summary.id),
    href: `/photos/${summary.id}${found.length > 0 ? `?bird=${found[0].detection_id}` : ''}`,
    tags: toSpeciesTags(summary.birds),
    date: summary.taken_at ?? summary.uploaded_at,
    place: summary.place,
    statusWord: getStatusWord(summary),
    width: summary.width,
    height: summary.height,
    linkedSha256: summary.linked_sha256 ?? null,
    boxes: found.map((bird) => ({
      detectionId: bird.detection_id,
      box: outline(bird.box, summary.width, summary.height),
    })),
  }
}
