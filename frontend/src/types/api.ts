// Raw shapes of the backend API. They mirror the records in
// species-data/output/species_info.json. Only src/api and src/lib read these;
// components get display types from types/view.ts.

// ---------- shared ----------

export type BirdColors = { primary: string[]; accent: string[] }

// Pixels of the photo, origin top left. x1 < x2 and y1 < y2.
export type Box = { x1: number; y1: number; x2: number; y2: number }

export type User = { id: number; username: string; email: string }

// A page of a list. next_cursor is null on the last page.
export type Page<T> = { items: T[]; total: number; next_cursor: string | null }

// Spring's ProblemDetail error body.
export type ProblemDetail = {
  type?: string
  title?: string
  status?: number
  detail?: string
  instance?: string
  fields?: { field: string; message: string }[]
  photo_id?: number // on a 409 for a photo the user already has
}

// ---------- auth ----------

export type CsrfResponse = { token: string; header_name: string }
export type LoginRequest = { email: string; password: string }
export type RegisterRequest = { username: string; email: string; password: string }

// ---------- birds ----------

export type MinMax = { min: number; max: number }

export type ImageCredit = {
  url: string
  page: string
  license: string // e.g. "CC BY-SA 4.0"
  credit: string
}

export type Source = {
  name: string
  url: string
  license: string
  used_for: string[]
  record_url?: string
  revision?: number
}

// One record of species_info.json, returned unchanged by GET /api/birds/{id}.
export type Bird = {
  id: string // "turdus_migratorius"
  label: string
  common_name: string
  scientific_name: string
  taxonomy: {
    order: string
    family: string
    family_common: string
    genus: string
  }
  external_ids: {
    inaturalist_taxon: number | null
    ebird_code: string | null
    banding_code: string | null
    wikidata: string | null
    avibase: string | null
  }
  size: {
    length_cm: MinMax | null
    wingspan_cm: MinMax | null
    mass_g: number | null
    wing_length_mm: number | null
    tail_length_mm: number | null
    beak_length_mm: number | null
    tarsus_length_mm: number | null
    hand_wing_index: number | null
    size_class: string | null // "small" | "medium" | "large"
    measurements_inferred_from_relative: boolean
  }
  appearance: {
    summary: string | null
    // The real data has `colors: null` for a few birds (18 of 854), so it can be null.
    colors: BirdColors | null
    plumage: {
      adult: string | null
      adult_male: string | null
      adult_female: string | null
      juvenile: string | null
    } | null // the real data has `plumage: null` for 38 of 854 birds
    sexually_dimorphic: boolean | null
    field_marks: string[]
  }
  habitat: {
    primary: string | null // "Forest"
    density: string | null // "open"
    description: string | null
    also?: string[] // further habitats, e.g. ["Desert"]
  }
  range: {
    summary: string | null
    range_size_km2: number | null
    centroid: { lat: number; lon: number } | null
    latitude: MinMax | null
    migration: string | null // "migratory"
    range_map: ImageCredit | null
    states?: Record<string, number> // "OH" -> reports, where the bird is regularly seen
  }
  ecology: {
    diet: string | null // "Invertivore"
    trophic_level: string | null // "Omnivore"
    diet_notes: string | null
    lifestyle: string | null
    clutch_size: number | null
    clutches_per_year: number | null
    egg_mass_g: number | null
    incubation_days: number | null
    fledging_days: number | null
    max_lifespan_years: number | null
  }
  population: {
    estimate: number | null
    estimate_ci95: { low: number; high: number } | null
    estimate_scope: string | null // "global"
    trend: {
      label: string | null // "stable"
      pct_per_year: number | null
      ci95: { low: number; high: number } | null
      period: string | null // "1966-2023"
      region: string | null
      n_routes: number | null
    } | null
  }
  conservation: {
    iucn_status: string | null // "LC"
    iucn_status_label: string | null // "Least Concern"
  }
  media: {
    image_url: string | null
    image_page: string | null
    image_license: string | null // "cc-by-nc"
    image_credit: string | null
    image_source: string | null // "iNaturalist"
    // 0-4 photos, best first (the image_* fields equal photos[0]). Older data has no such list.
    photos?: BirdPhoto[]
  }
  sources: Source[]
  meta: { schema_version: string; matched_names: Record<string, string> }
}

// One licensed photo of a bird.
export type BirdPhoto = {
  url: string // ~500 px
  thumb_url: string | null // ~240 px
  page: string | null
  license: string | null // "cc-by", "CC BY-SA 4.0"
  credit: string | null
  source: string | null // "iNaturalist", "Wikimedia Commons"
  sex?: 'male' | 'female' | null // from the iNaturalist annotation, when someone tagged it
  life_stage?: 'juvenile' | null // the same; never on the first photo
}

// GET /api/birds returns this smaller shape.
export type BirdSummary = {
  id: string
  common_name: string
  scientific_name: string
  family_common: string
  habitat_primary: string | null
  colors: BirdColors
  photo: BirdPhoto | null // the first photo, null when the bird has none
}

export type BirdListResponse = Page<BirdSummary>

// ---------- photos ----------

export type PhotoStatus = 'PENDING' | 'CLASSIFIED' | 'FAILED'
export type ReviewStatus =
  | 'UNREVIEWED'
  | 'CONFIRMED'
  | 'CORRECTED'
  | 'REJECTED' // not a bird
  | 'TOO_BLURRY'
  | 'UNRELIABLE' // discarded: impossible to tell
export type ReviewAction =
  'confirm' | 'correct' | 'no' | 'not_sure' | 'reject' | 'blurry' | 'discard' | 'undo'
// The tabs of the review page. discarded: also what is too blurry or not a bird. wrong_guess: the user said no to the name.
// automatic: the model was sure, and nobody has looked at it.
export type ReviewList =
  'to_review' | 'reviewed' | 'wrong_guess' | 'not_sure' | 'discarded' | 'automatic'
export type ReviewCounts = Record<ReviewList, number>
export type PhotoShow = 'all' | 'review' | 'spotted' | 'nobird'
// uploaded: last upload first. newest / oldest: by the day the photo was taken. place: A to Z.
export type PhotoSort = 'uploaded' | 'newest' | 'oldest' | 'place'

// One guess of the model for one bird.
export type Guess = {
  label: string // "Turdus_migratorius"
  common_name: string
  confidence: number // 0 to 1
  species_id: string | null // null if the label is not in the species table
  scientific_name: string // the label with spaces when the species is unknown
  colors: BirdColors
  photo?: BirdPhoto | null // from the guide, to compare with
}

export type ConfirmedSpecies = {
  species_id: string
  common_name: string
  scientific_name: string
  colors: BirdColors
}

// One bird found on a photo.
export type Detection = {
  id: number
  photo_id: number
  box: Box
  detector_confidence: number
  needs_review: boolean
  species_id: string | null // the best guess (top[0]); null if not in the species table
  top: Guess[] // 1 to 5 guesses, best first
  review_status: ReviewStatus
  confirmed_species: string | null
  confirmed: ConfirmedSpecies | null
  // The model was unsure, and a sure photo of the same bird gives the name.
  from_group?: ConfirmedSpecies | null
  not_sure?: boolean // the user could not say; still UNREVIEWED
  wrong_species?: string | null // the name the user said no to; still UNREVIEWED
}

export type Photo = {
  id: number
  original_name: string
  uploaded_at: string // ISO, UTC, with Z
  taken_at: string | null // camera clock, NO time zone
  camera: string | null
  place: string | null // where it was taken: "Seattle, Washington"
  width: number // as displayed, after rotation
  height: number
  status: PhotoStatus
  model_version: string | null
  detections: Detection[]
  // The original is in the user's own folder, under this hash; the app only has a preview.
  linked_sha256?: string | null
  group_id?: number | null // photos taken together have the same number
  group_size?: number // with this photo; 1 without a group
  suggestion_id?: number | null // photos that may show the same bird, until the user has answered
}

// One bird on a My photos card: the species it is tagged as and where it is on the photo.
export type BirdTag = {
  detection_id: number
  species_id: string | null // the user's choice, else the name from the group, else the best guess
  name: string
  box: Box
  colors: BirdColors
  review_status: ReviewStatus
  needs_review: boolean
  from_group?: boolean // the name comes from another photo of the same bird
}

// One card on My photos.
export type PhotoSummary = {
  id: number
  original_name: string
  uploaded_at: string
  taken_at: string | null
  place: string | null
  width: number
  height: number
  status: PhotoStatus
  bird_count: number // detections that the user did not set aside (not a bird, too blurry, discarded)
  // The next four describe the "lead bird" (the first of those); all null when none.
  common_name: string | null
  species_id: string | null
  colors: BirdColors | null
  review_status: ReviewStatus | null
  birds: BirdTag[] // every bird the user did not set aside
  too_blurry?: number // birds nobody can tell; they are not in `birds`
  group_id?: number | null
  group_size: number // photos taken together, this one included; 1 without a group
  group_birds?: GroupBird[] | null // on the card of a group: every species on its photos
  linked_sha256?: string | null // as in Photo
}

// A species the user has photos of.
export type PhotoSpecies = {
  species_id: string
  name: string
  colors: BirdColors
  photo_count: number
}

// A town the user can choose as the place of a photo.
export type Place = { name: string; latitude: number; longitude: number }

export type PhotoListResponse = Page<PhotoSummary>

// How many photos each PhotoShow has, and how many groups there are.
export type PhotoCounts = Record<PhotoShow | 'groups' | 'suggestions', number>

// A species on the photos of a group.
export type GroupBird = {
  name: string
  species_id: string | null
  colors: BirdColors
  count: number // the most of them on one photo
  unsure: boolean // only a guess so far, on every photo
}

// Photos taken together, in the order they were taken. A suggestion waits for a yes or no.
export type PhotoGroup = {
  id: number
  suggestion: boolean
  by_hand: boolean // the user made or changed it; the app leaves it alone
  photos: PhotoSummary[]
}

// How it was before a change of the groups. Only the backend looks inside.
export type GroupUndo = { photos: unknown[]; birds: unknown[]; refused: number[] }

// One bird that waits for the user's yes or no.
// Photos uploaded one after the other on one day: from `from` up to, but not including, `to`.
export type UploadBatch = { from: string; to: string; photos: number }

// A day ("2026-12-31", the user's own) on which photos were identified, with its waiting birds.
export type ReviewDay = { day: string; birds: number }

export type ReviewItem = {
  detection: Detection
  crop: Box // the part of the photo that /api/detections/{id}/crop shows
  original_name: string
  width: number // of the whole photo
  height: number
  uploaded_at: string // when it was identified
  taken_at: string | null
  place: string | null
  linked_sha256?: string | null // as in Photo
  // The photos of the group on which this bird waits, this one first. One answer names it on all.
  photo_ids?: number[]
  detection_ids?: number[] // this bird on each of those photos
}

// A file on the user's computer that is already one of their photos. Not linked: the app has a
// full copy too.
export type KnownPhoto = { sha256: string; id: number; linked: boolean }

// Body of PATCH /api/detections/{id}.
export type ReviewRequest = { action: ReviewAction; species?: string; also?: number[] }

// ---------- sightings ----------

export type SightingRow = {
  species_id: string
  name: string
  count: number // every sighting, both kinds
  manual_count: number // only those made with +
  first_seen: string
  last_seen: string
  colors: BirdColors
  photo?: BirdPhoto | null
}

export type SightingsResponse = { items: SightingRow[] }
