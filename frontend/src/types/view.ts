// Display types: what components receive. Everything is already formatted for the screen,
// so components never need to know the raw API shape (see types/api.ts for that).

import type { Box, PhotoStatus, ReviewStatus } from './api'

// ---------- colors ----------

// The four shades a bird gives to its page. Hex strings.
export type BirdTheme = { deep: string; pop: string; soft: string; soft2: string }

// One entry of the color key on the sticker card.
export type ColorKeyItem = { name: string; swatch: string }

// ---------- bird page ----------

// A habitat shown on the bird page. `photoId` picks the habitat photo (lib/habitats.ts).
export type HabitatView = {
  photoId: string
  label: string | null // "forest"; null when the habitat is unknown
  name: string | null // label with the density word in front: "open forest"
}

// A picture with its credit. Used for the bird photo and the range map.
export type CreditedImage = {
  url: string
  largeUrl?: string // about 1024 px, for the bird page and the whole window
  thumbUrl?: string // small version for cards and thumbnails
  pageUrl: string | null // where the image lives (the source link)
  credit: string | null // "(c) Jane Doe"
  source: string | null // "iNaturalist"
  licenseLabel: string // "CC0 (public domain)", "CC BY"
  licenseUrl: string | null // Creative Commons page, only when the data gives the version
  sex?: 'male' | 'female' // only for bird photos tagged with the sex
  juvenile?: true // only for bird photos tagged as a young bird
}

export type PlumageRow = { label: 'Adult' | 'Male' | 'Female' | 'Juvenile'; text: string }

export type SourceView = { name: string; url: string; license: string }

// Everything the bird page cards need. A value of null or an empty array
// means "hide that row". Strings are final: units, rounding and wording are done.
export type BirdView = {
  id: string
  commonName: string // falls back to the scientific name when missing
  scientificName: string
  familyCommon: string | null
  colorKey: ColorKeyItem[] // known color names only, primary first, no duplicates
  theme: BirdTheme
  photo: CreditedImage | null // the first of `photos`; null unless the license is allowed
  photos: CreditedImage[] // every photo that may be shown, best first

  fieldMarks: string[] // first letter capitalized
  plumage: PlumageRow[] // only the ones with text
  summary: string | null

  size: {
    length: string | null // "9.1–11 in (23–28 cm)"
    wingspan: string | null
    weight: string | null // "2.8 oz (78.5 g)"
    estimated: boolean // true: show "estimated from a related species"
  }
  diet: { line: string | null; notes: string | null }
  range: {
    migration: string | null
    habitatText: string | null // habitat.description
    summary: string | null
    foundIn: string | null // "Regularly seen in 31 US states: ..."
    map: CreditedImage | null // null unless allowed
  }
  status: {
    conservation: string | null // "Least Concern (LC)"
    population: string | null // "About 561 million worldwide"
    trend: string | null // "Stable, +0.07% a year (1966–2023)"
  }
  life: string[] // "About 3.4 eggs per clutch", ...
  habitats: HabitatView[] // the main one first; tabs only when more than one
  taxonomyLine: string | null // "Passeriformes · Turdidae · Turdus"
  sources: SourceView[]
}

// ---------- photos ----------

// One bird on a photo, ready to show.
export type GuessView = {
  label: string
  name: string
  scientificName: string
  speciesId: string | null // null when the species table does not know it
  percent: number // 0 to 100, whole number
  unusual: boolean // not regularly seen in the area: listed after the birds that are
  photo: CreditedImage | null // from the guide
}

export type ConfidenceWord = 'Confident' | 'Check this one'

export type DetectionView = {
  id: number
  photoId: number
  number: number // 1, 2, 3... the number drawn on the box
  box: Box
  name: string // confirmed name, else the best guess
  scientificName: string
  speciesId: string | null // confirmed species, else the best guess's
  percent: number // confidence of the best guess, 0 to 100
  stateWord: ConfidenceWord
  needsReview: boolean // the model was unsure, and no other photo of the group gives the name
  fromGroup: boolean // the name comes from another photo of the same bird
  reviewStatus: ReviewStatus
  guesses: GuessView[] // all of them, best first
  theme: BirdTheme // from the name's colors, or the neutral theme
}

export type PhotoView = {
  id: number
  linkedSha256: string | null // the original is in the user's own folder
  fileName: string
  uploadedAt: string // ISO
  takenAt: string | null
  camera: string | null
  place: string | null
  width: number
  height: number
  status: PhotoStatus
  failed: boolean // status is FAILED: show "Didn't finish" and a retry button
  pending: boolean // status is PENDING: the model is still working on it
  fileUrl: string // /api/photos/{id}/file
  thumbUrl: string
  groupId: number | null
  groupSize: number // photos taken together, this one included
  detections: DetectionView[]
}

// The status word on a My photos card.
export type PhotoStatusWord =
  'Spotted' | 'Needs review' | 'No bird' | 'Too blurry' | 'Identifying…' | "Didn't finish"

// One species on a card, with how many birds of it are on the photo.
export type SpeciesTag = { name: string; count: number; pop: string }

// The outline of a bird the user searched for, in pixels of the photo.
export type CardBox = { detectionId: number; box: Box }

// A bird to draw a box around on an enlarged photo.
export type OutlinedBird = CardBox & { pop: string } // the bird's pop shade

// One card on My photos.
export type PhotoCardView = {
  id: number
  fileName: string
  thumbUrl: string
  href: string // opens the photo, on the bird that was searched for
  opens: string // "Review", "Photo notes" or, for a group, "All 3 photos"
  groupTags: SpeciesTag[] // of a group: every species on its photos; empty without a group
  toCheck: number // of a group: species that are only a guess, next to the sure ones
  tags: SpeciesTag[] // every species on the photo, once each
  date: string // ISO: the day it was taken, or else uploaded
  place: string | null
  statusWord: PhotoStatusWord
  groupId: number | null
  groupSize: number // photos taken together, this one included
  width: number
  height: number
  boxes: CardBox[] // the birds that match the search; empty without one
  birds: OutlinedBird[] // every bird, for the enlarged photo
  linkedSha256: string | null // the original is in the user's own folder
}

// ---------- sightings and recent birds ----------

// One species the user has seen. Keyed by bird id in `Sightings`.
export type Sighting = {
  count: number // every sighting, both kinds; always 1 or more
  manualCount: number // only those made with +; the - button needs at least 1
  name: string
  pop: string // the bird's pop shade
  firstSeen: string // ISO
  lastSeen: string // ISO
  photo: CreditedImage | null // from the guide
}
export type Sightings = Record<string, Sighting>

export type RecentBird = { id: string; name: string; pop: string }
