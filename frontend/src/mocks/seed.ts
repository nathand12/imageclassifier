// The starting data of the mock API: four photos and a few sightings for the test user.

import type { BirdColors, Detection, Guess, Photo, Place } from '../types/api'
import { findBird } from './fixtures/birds'
import type { SightingRecord } from './state'

const NO_COLORS: BirdColors = { primary: [], accent: [] }

// One guess of the model, with the species data filled in from the fixtures.
export function makeGuess(speciesId: string, confidence: number): Guess {
  const bird = findBird(speciesId)
  if (!bird) {
    // A label that is not in the species table (species_id is null).
    return {
      label: speciesId,
      common_name: 'Unlisted Bird',
      confidence,
      species_id: null,
      scientific_name: speciesId.replace(/_/g, ' '),
      colors: NO_COLORS,
    }
  }
  return {
    label: bird.label,
    common_name: bird.common_name,
    confidence,
    species_id: bird.id,
    scientific_name: bird.scientific_name,
    colors: bird.appearance.colors ?? NO_COLORS,
  }
}

const OTHER_GUESSES = [
  'cyanocitta_cristata',
  'cardinalis_cardinalis',
  'agelaius_phoeniceus',
  'anas_platyrhynchos',
  'Some_unlisted_bird',
]

// Five guesses: the best one first, then fixed others so "other guesses" has something to show.
export function makeTop(speciesId: string, confidence: number): Guess[] {
  const rest = OTHER_GUESSES.filter((id) => id !== speciesId).slice(0, 4)
  const left = 1 - confidence
  return [
    makeGuess(speciesId, confidence),
    ...rest.map((id, i) => makeGuess(id, Number((left * [0.5, 0.25, 0.15, 0.1][i]).toFixed(3)))),
  ]
}

export function makeDetection(
  id: number,
  photoId: number,
  speciesId: string,
  confidence: number,
  box: Detection['box'],
  needsReview = false,
): Detection {
  const top = makeTop(speciesId, confidence)
  return {
    id,
    photo_id: photoId,
    box,
    detector_confidence: 0.9,
    needs_review: needsReview,
    species_id: top[0].species_id,
    top,
    review_status: 'UNREVIEWED',
    confirmed_species: null,
    confirmed: null,
  }
}

// Boxes as fractions of a 4000 x 3000 photo.
export const BOXES = [
  { x1: 1210, y1: 640, x2: 2105, y2: 1730 },
  { x1: 2300, y1: 900, x2: 3100, y2: 1900 },
  { x1: 400, y1: 1500, x2: 1100, y2: 2500 },
]

export const PLACES: Place[] = [
  { name: 'Portland, Maine', latitude: 43.66, longitude: -70.26 },
  { name: 'Portland, Oregon', latitude: 45.52, longitude: -122.68 },
  { name: 'Seattle, Washington', latitude: 47.61, longitude: -122.33 },
]

export function buildSeedPhotos(): Photo[] {
  const base = {
    width: 4000,
    height: 3000,
    model_version: 'mock',
    camera: null,
    taken_at: null,
    place: null,
  }
  return [
    {
      ...base,
      id: 1,
      original_name: 'one_bird_test.jpg',
      uploaded_at: '2027-01-20T18:04:11Z',
      taken_at: '2027-01-18T07:41:12',
      camera: 'TEST CAMERA',
      place: 'Seattle, Washington',
      status: 'CLASSIFIED',
      detections: [makeDetection(11, 1, 'turdus_migratorius', 0.94, BOXES[0])],
    },
    {
      ...base,
      id: 2,
      original_name: 'several_birds_test.jpg',
      uploaded_at: '2027-01-19T10:00:00Z',
      status: 'CLASSIFIED',
      detections: [
        {
          ...makeDetection(21, 2, 'turdus_migratorius', 0.94, BOXES[0]),
          review_status: 'CONFIRMED',
          confirmed_species: 'turdus_migratorius',
          confirmed: confirmedOf('turdus_migratorius'),
        },
        makeDetection(22, 2, 'cyanocitta_cristata', 0.71, BOXES[1], true),
        makeDetection(23, 2, 'cardinalis_cardinalis', 0.97, BOXES[2]),
      ],
    },
    {
      ...base,
      id: 3,
      original_name: 'no_bird_test.jpg',
      uploaded_at: '2027-01-18T09:30:00Z',
      status: 'CLASSIFIED',
      detections: [],
    },
    {
      ...base,
      id: 4,
      original_name: 'failed_test.jpg',
      uploaded_at: '2027-01-17T12:00:00Z',
      status: 'FAILED',
      model_version: null,
      detections: [],
    },
  ]
}

export function confirmedOf(speciesId: string): NonNullable<Detection['confirmed']> {
  const guess = makeGuess(speciesId, 1)
  return {
    species_id: speciesId,
    common_name: guess.common_name,
    scientific_name: guess.scientific_name,
    colors: guess.colors,
  }
}

// One photo sighting for every bird the model was sure about or the user confirmed (the two
// robins and the cardinal on photos 1 and 2), and two manual ones.
export function buildSeedSightings(photos: Photo[]): SightingRecord[] {
  const [robin, , cardinal] = photos[1].detections
  return [
    {
      id: 1,
      speciesId: 'turdus_migratorius',
      kind: 'photo',
      at: '2027-01-19T10:00:00Z',
      detectionId: robin.id,
    },
    {
      id: 4,
      speciesId: 'turdus_migratorius',
      kind: 'photo',
      at: '2027-01-18T07:41:12Z',
      detectionId: photos[0].detections[0].id,
    },
    {
      id: 5,
      speciesId: 'cardinalis_cardinalis',
      kind: 'photo',
      at: '2027-01-19T10:00:00Z',
      detectionId: cardinal.id,
    },
    {
      id: 2,
      speciesId: 'turdus_migratorius',
      kind: 'manual',
      at: '2027-01-21T08:00:00Z',
      detectionId: null,
    },
    {
      id: 3,
      speciesId: 'cardinalis_cardinalis',
      kind: 'manual',
      at: '2027-01-22T08:00:00Z',
      detectionId: null,
    },
  ]
}
