// Raw Photo / PhotoSummary (API) -> display types for the photo pages.

import type { BirdTag, Box, Detection, Photo, PhotoSummary } from '../types/api'
import type {
  ConfidenceWord,
  DetectionView,
  GuessView,
  OutlinedBird,
  PhotoCardView,
  PhotoStatusWord,
  PhotoView,
  SpeciesTag,
} from '../types/view'
import { photoFileUrl, photoThumbUrl } from '../api/photos'
import { getBirdTheme } from './colors'
import { toCreditedPhoto } from './toBirdView'

// The backend lists the birds of the area first. So a guess the model is more sure about than the
// first one can only come later because it is unusual there.
function toGuessView(guess: Detection['top'][number], first: number): GuessView {
  return {
    label: guess.label,
    name: guess.common_name,
    scientificName: guess.scientific_name,
    speciesId: guess.species_id,
    percent: Math.round(guess.confidence * 100),
    unusual: guess.confidence > first,
    photo: toCreditedPhoto(guess.photo),
  }
}

// `index` is the position in the photo's detection list; the box number is index + 1.
export function toDetectionView(detection: Detection, index: number): DetectionView {
  const best = detection.top[0]
  // A confirmed (or corrected) species wins, then the name from the group, then the best guess.
  const fromGroup = !detection.confirmed && detection.from_group != null
  const confirmed = detection.confirmed ?? detection.from_group
  const colors = confirmed?.colors ?? best?.colors ?? null
  const stateWord: ConfidenceWord = detection.needs_review ? 'Check this one' : 'Confident'

  const speciesId = confirmed?.species_id ?? detection.confirmed_species ?? detection.species_id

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
    needsReview: detection.needs_review && !fromGroup,
    fromGroup,
    reviewStatus: detection.review_status,
    guesses: detection.top.map((guess) => toGuessView(guess, best.confidence)),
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
    groupId: photo.group_id ?? null,
    groupSize: photo.group_size ?? 1,
    detections: photo.detections.map(toDetectionView),
  }
}

const waits = (bird: BirdTag) =>
  bird.needs_review && bird.review_status === 'UNREVIEWED' && !bird.from_group

// The status word on a My photos card, in this order: still working, not finished, no birds (that can be told),
// a bird the model was unsure about and nobody looked at, and otherwise "Spotted".
export function getStatusWord(summary: PhotoSummary): PhotoStatusWord {
  if (summary.status === 'PENDING') return 'Identifying…'
  if (summary.status === 'FAILED') return "Didn't finish"
  if (summary.birds.length === 0) return summary.too_blurry ? 'Too blurry' : 'No bird'
  return summary.birds.some(waits) ? 'Needs review' : 'Spotted'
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

export const toOutlinedBirds = (birds: BirdTag[]): OutlinedBird[] =>
  birds.map((bird) => ({
    detectionId: bird.detection_id,
    box: bird.box,
    pop: getBirdTheme(bird.colors, bird.species_id).pop,
  }))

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
  // A click on a photo with a bird that waits starts the review there. After a search, only if
  // the bird that was found is the one that waits.
  const review = (found.length > 0 ? found : summary.birds).some(waits)
  const group = summary.group_size > 1 ? summary.group_id : null
  const inGroup = group ? (summary.group_birds ?? []) : []
  const sure = inGroup.filter((bird) => !bird.unsure)
  const notes = `/photos/${summary.id}${found.length > 0 ? `?bird=${found[0].detection_id}` : ''}`
  return {
    id: summary.id,
    fileName: summary.original_name,
    thumbUrl: photoThumbUrl(summary.id),
    href: review ? `/review?photo=${summary.id}` : group ? `/photos/groups?group=${group}` : notes,
    opens: review ? 'Review' : group ? `All ${summary.group_size} photos` : 'Photo notes',
    tags: toSpeciesTags(summary.birds),
    groupTags: (sure.length > 0 ? sure : inGroup).map(({ name, count, colors, species_id }) => ({
      name,
      count,
      pop: getBirdTheme(colors, species_id).pop,
    })),
    toCheck: sure.length > 0 ? inGroup.length - sure.length : 0,
    date: summary.taken_at ?? summary.uploaded_at,
    place: summary.place,
    statusWord: getStatusWord(summary),
    groupId: summary.group_id ?? null,
    groupSize: summary.group_size,
    width: summary.width,
    height: summary.height,
    linkedSha256: summary.linked_sha256 ?? null,
    birds: toOutlinedBirds(summary.birds),
    boxes: found.map((bird) => ({
      detectionId: bird.detection_id,
      box: outline(bird.box, summary.width, summary.height),
    })),
  }
}
