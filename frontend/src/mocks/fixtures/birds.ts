// Bird fixtures for the mock API.
//   - robin.json: the real American Robin record from species-data, UNCHANGED.
//   - realBirds.json: 23 more real records copied from the same file.
//   - TEST_BIRDS below: five hand-made edge-case birds. They are TEST DATA, not real birds;
//     their ids start with "test_" and their names say "(test data)".

import type { Bird, BirdSummary } from '../../types/api'
import realBirdsJson from './realBirds.json'
import robinJson from './robin.json'

export const ROBIN = robinJson as unknown as Bird
const REAL_BIRDS = realBirdsJson as unknown as Bird[]

// A bird where every nullable field is null.
const ALL_NULL: Bird = {
  id: 'test_all_null_bird',
  label: 'Test_all_null_bird',
  common_name: 'All-Null Bird (test data)',
  scientific_name: 'Testus nullus',
  taxonomy: {
    order: 'Testiformes',
    family: 'Testidae',
    family_common: 'Test Birds',
    genus: 'Testus',
  },
  external_ids: {
    inaturalist_taxon: null,
    ebird_code: null,
    banding_code: null,
    wikidata: null,
    avibase: null,
  },
  size: {
    length_cm: null,
    wingspan_cm: null,
    mass_g: null,
    wing_length_mm: null,
    tail_length_mm: null,
    beak_length_mm: null,
    tarsus_length_mm: null,
    hand_wing_index: null,
    size_class: null,
    measurements_inferred_from_relative: false,
  },
  appearance: {
    summary: null,
    colors: null,
    plumage: { adult: null, adult_male: null, adult_female: null, juvenile: null },
    sexually_dimorphic: null,
    field_marks: [],
  },
  habitat: { primary: null, density: null, description: null },
  range: {
    summary: null,
    range_size_km2: null,
    centroid: null,
    latitude: null,
    migration: null,
    range_map: null,
  },
  ecology: {
    diet: null,
    trophic_level: null,
    diet_notes: null,
    lifestyle: null,
    clutch_size: null,
    clutches_per_year: null,
    egg_mass_g: null,
    incubation_days: null,
    fledging_days: null,
    max_lifespan_years: null,
  },
  population: { estimate: null, estimate_ci95: null, estimate_scope: null, trend: null },
  conservation: { iucn_status: null, iucn_status_label: null },
  media: {
    image_url: null,
    image_page: null,
    image_license: null,
    image_credit: null,
    image_source: null,
  },
  sources: [],
  meta: { schema_version: '1.0', matched_names: {} },
}

// A tiny generated picture, so no photo file or network is needed.
const TEST_PHOTO_URL =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#cfd8dc"/><text x="200" y="155" text-anchor="middle" font-size="26" font-family="sans-serif" fill="#37474f">test photo (cc0)</text></svg>',
  )

// A bird whose photo license is allowed (cc0), so the page shows a photo with a credit line.
const CC0_PHOTO: Bird = {
  ...ALL_NULL,
  id: 'test_cc0_photo_bird',
  label: 'Test_cc0_photo_bird',
  common_name: 'Photo Bird (test data)',
  scientific_name: 'Testus photographicus',
  appearance: {
    ...ALL_NULL.appearance,
    colors: { primary: ['blue'], accent: ['yellow'] },
    summary: 'Made-up test bird with an allowed photo.',
  },
  habitat: { primary: 'Wetland', density: 'dense', description: null, also: ['Desert'] },
  range: { ...ALL_NULL.range, states: { OH: 120, AZ: 40 } },
  media: {
    image_url: TEST_PHOTO_URL,
    image_page: 'https://example.com/test-photo',
    image_license: 'cc0',
    image_credit: 'Test Photographer',
    image_source: 'Example Source',
    photos: [
      {
        url: TEST_PHOTO_URL,
        thumb_url: TEST_PHOTO_URL,
        page: 'https://example.com/test-photo',
        license: 'cc0',
        credit: 'Test Photographer',
        source: 'Example Source',
      },
      {
        url: TEST_PHOTO_URL,
        thumb_url: null,
        page: 'https://example.com/test-photo-2',
        license: 'CC BY-SA 4.0',
        credit: '(c) Second Photographer, some rights reserved (CC BY-SA)',
        source: 'Wikimedia Commons',
        sex: 'male',
      },
      {
        // Not allowed (non-commercial): the page must leave it out.
        url: TEST_PHOTO_URL,
        thumb_url: null,
        page: 'https://example.com/test-photo-3',
        license: 'cc-by-nc',
        credit: '(c) Third Photographer (CC BY-NC)',
        source: 'iNaturalist',
      },
      {
        url: TEST_PHOTO_URL,
        thumb_url: null,
        page: 'https://example.com/test-photo-4',
        license: 'cc-by',
        credit: '(c) Fourth Photographer, some rights reserved (CC BY)',
        source: 'iNaturalist',
        sex: 'male',
        life_stage: 'juvenile',
      },
    ],
  },
}

// An unknown color name next to a known one.
const UNKNOWN_COLOR: Bird = {
  ...ALL_NULL,
  id: 'test_unknown_color_bird',
  label: 'Test_unknown_color_bird',
  common_name: 'Odd-Color Bird (test data)',
  scientific_name: 'Testus chromaticus',
  appearance: {
    ...ALL_NULL.appearance,
    colors: { primary: ['chartreuse', 'green'], accent: ['iridescent'] },
  },
  habitat: { primary: 'Forest', density: 'open', description: null },
}

// Only black, white and gray, and a habitat that has no matching photo.
const MONOCHROME: Bird = {
  ...ALL_NULL,
  id: 'test_monochrome_bird',
  label: 'Test_monochrome_bird',
  common_name: 'Gray-Scale Bird (test data)',
  scientific_name: 'Testus monochromus',
  appearance: { ...ALL_NULL.appearance, colors: { primary: ['black', 'white'], accent: ['gray'] } },
  habitat: { primary: 'Tundra', density: 'open', description: 'A habitat with no matching photo.' },
}

const LONG_TEXT =
  'This is made-up test text that goes on for a long time to check clamping. '.repeat(14)

// Very long summary, diet notes and range summary.
const LONG: Bird = {
  ...ALL_NULL,
  id: 'test_long_text_bird',
  label: 'Test_long_text_bird',
  common_name: 'Long-Winded Bird (test data)',
  scientific_name: 'Testus verbosus',
  appearance: {
    ...ALL_NULL.appearance,
    colors: { primary: ['red'], accent: [] },
    summary: LONG_TEXT,
    field_marks: ['a very long field mark that keeps going and going'],
  },
  ecology: {
    ...ALL_NULL.ecology,
    diet: 'Omnivore',
    trophic_level: 'Omnivore',
    diet_notes: LONG_TEXT,
  },
  range: { ...ALL_NULL.range, summary: LONG_TEXT },
  habitat: { primary: 'Grassland', density: 'semi-open', description: LONG_TEXT },
}

export const TEST_BIRDS: Bird[] = [ALL_NULL, CC0_PHOTO, UNKNOWN_COLOR, MONOCHROME, LONG]

export const ALL_BIRDS: Bird[] = [ROBIN, ...REAL_BIRDS, ...TEST_BIRDS].sort((a, b) =>
  a.common_name.localeCompare(b.common_name),
)

export function findBird(id: string): Bird | undefined {
  return ALL_BIRDS.find((bird) => bird.id === id)
}

// The old single image_* photo as a BirdPhoto, or null.
function singlePhoto(media: Bird['media']): BirdSummary['photo'] {
  if (!media.image_url) return null
  return {
    url: media.image_url,
    thumb_url: null,
    page: media.image_page,
    license: media.image_license,
    credit: media.image_credit,
    source: media.image_source,
  }
}

export function toSummary(bird: Bird): BirdSummary {
  return {
    id: bird.id,
    common_name: bird.common_name,
    scientific_name: bird.scientific_name,
    family_common: bird.taxonomy.family_common,
    habitat_primary: bird.habitat.primary,
    colors: bird.appearance.colors ?? { primary: [], accent: [] },
    photo: bird.media.photos?.[0] ?? singlePhoto(bird.media),
  }
}
