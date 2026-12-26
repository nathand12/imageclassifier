// Habitat values -> a label and a habitat photo.

export type HabitatPhotoId =
  | 'forest'
  | 'shrubland'
  | 'grassland'
  | 'wetland'
  | 'river'
  | 'coast'
  | 'ocean'
  | 'desert'
  | 'rock'
  | 'meadow'
  | 'sky'

export type HabitatPhoto = {
  file: string // address of the picture, served from public/habitats/
  alt: string // describes the habitat for screen readers
  credit: string // photographer; empty until the photo is approved
  source: string // where it came from, e.g. "Wikimedia Commons"
  sourceUrl: string
  license: string // e.g. "CC BY 4.0"
}

// credit, source, sourceUrl and license stay empty until a habitat photo with a usable license is added.
// A missing file or empty credit makes the card show the flat stand-in box (see hasUsablePhoto).
export const HABITAT_PHOTOS: Record<HabitatPhotoId, HabitatPhoto> = {
  forest: {
    file: '/habitats/forest.jpg',
    alt: 'Sunlight through tall trees in a forest',
    credit: '',
    source: '',
    sourceUrl: '',
    license: '',
  },
  shrubland: {
    file: '/habitats/shrubland.jpg',
    alt: 'Low shrubs and bushes across open land',
    credit: '',
    source: '',
    sourceUrl: '',
    license: '',
  },
  grassland: {
    file: '/habitats/grassland.jpg',
    alt: 'A wide grassland under an open sky',
    credit: '',
    source: '',
    sourceUrl: '',
    license: '',
  },
  wetland: {
    file: '/habitats/wetland.jpg',
    alt: 'Shallow water with reeds in a wetland',
    credit: '',
    source: '',
    sourceUrl: '',
    license: '',
  },
  river: {
    file: '/habitats/river.jpg',
    alt: 'A river bending between green banks',
    credit: '',
    source: '',
    sourceUrl: '',
    license: '',
  },
  coast: {
    file: '/habitats/coast.jpg',
    alt: 'Waves reaching a sandy coast',
    credit: '',
    source: '',
    sourceUrl: '',
    license: '',
  },
  ocean: {
    file: '/habitats/ocean.jpg',
    alt: 'Open ocean to the horizon',
    credit: '',
    source: '',
    sourceUrl: '',
    license: '',
  },
  desert: {
    file: '/habitats/desert.jpg',
    alt: 'Dry desert ground with sparse plants',
    credit: '',
    source: '',
    sourceUrl: '',
    license: '',
  },
  rock: {
    file: '/habitats/rock.jpg',
    alt: 'Bare rocky ground and boulders',
    credit: '',
    source: '',
    sourceUrl: '',
    license: '',
  },
  meadow: {
    file: '/habitats/meadow.jpg',
    alt: 'A flowering meadow in open country',
    credit: '',
    source: '',
    sourceUrl: '',
    license: '',
  },
  sky: {
    file: '/habitats/sky.jpg',
    alt: 'Open sky with soft clouds',
    credit: '',
    source: '',
    sourceUrl: '',
    license: '',
  },
}

// True when the entry has a photo that may be shown (it has a credit and a license).
// When false, the card shows the flat #E8EEF0 stand-in box with the habitat label.
// An image that fails to load at run time falls back to the same box, in the component.
export function hasUsablePhoto(photo: HabitatPhoto): boolean {
  return Boolean(photo.file && photo.credit && photo.source && photo.license)
}

// One row of the habitat table.
type HabitatRow = { value: string; label: string; photoId: HabitatPhotoId }

export const HABITAT_ROWS: HabitatRow[] = [
  { value: 'Forest', label: 'forest', photoId: 'forest' },
  { value: 'Woodland', label: 'woodland', photoId: 'forest' },
  { value: 'Shrubland', label: 'shrubland', photoId: 'shrubland' },
  { value: 'Grassland', label: 'grassland', photoId: 'grassland' },
  { value: 'Wetland', label: 'wetland', photoId: 'wetland' },
  { value: 'Riverine', label: 'river', photoId: 'river' },
  { value: 'Coastal', label: 'coast', photoId: 'coast' },
  { value: 'Marine', label: 'ocean', photoId: 'ocean' },
  { value: 'Desert', label: 'desert', photoId: 'desert' },
  { value: 'Rock', label: 'rocky ground', photoId: 'rock' },
  { value: 'Human Modified', label: 'open country', photoId: 'meadow' },
]

export type HabitatInfo = {
  photoId: HabitatPhotoId
  label: string | null // null when the habitat is unknown
  name: string | null // label with the density word in front, e.g. "open forest"
}

// Matching ignores case and surrounding spaces. Unknown or null gives the sky photo.
export function getHabitat(primary: string | null, density: string | null = null): HabitatInfo {
  const wanted = (primary ?? '').trim().toLowerCase()
  const row = HABITAT_ROWS.find((r) => r.value.toLowerCase() === wanted)
  if (!row) return { photoId: 'sky', label: null, name: null }
  // "open country" already says how open it is.
  const word = row.label === 'open country' ? '' : (density ?? '').trim().toLowerCase()
  return { photoId: row.photoId, label: row.label, name: word ? `${word} ${row.label}` : row.label }
}
