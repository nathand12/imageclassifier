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
  credit: string // photographer
  source: string // where it came from, e.g. "Wikimedia Commons"
  sourceUrl: string
  license: string // e.g. "CC BY 4.0"
}

// Real photos from Wikimedia Commons, cropped and made smaller. Each credit is shown under its photo.
// Without a credit the card shows a flat box instead (see hasUsablePhoto).
export const HABITAT_PHOTOS: Record<HabitatPhotoId, HabitatPhoto> = {
  forest: {
    file: '/habitats/forest.jpg',
    alt: 'Mossy fallen trunks in a green forest',
    credit: 'Vitaly Repin',
    source: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Beech_forest_Molla,_Sweden_-_2021.jpg',
    license: 'CC BY-SA 4.0',
  },
  shrubland: {
    file: '/habitats/shrubland.jpg',
    alt: 'Sagebrush under a wide cloudy sky, with hills far away',
    credit: 'Shadowmeld Photography',
    source: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Oregon_Sagebrush_Landscape_PLC-MT-OR-1.jpg',
    license: 'CC BY-SA 4.0',
  },
  grassland: {
    file: '/habitats/grassland.jpg',
    alt: 'Tall prairie grass and wildflowers under a cloudy sky',
    credit: 'Sixflashphoto',
    source: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Three_Creeks_-_Prairie_in_Ohio_1.jpg',
    license: 'CC BY-SA 4.0',
  },
  wetland: {
    file: '/habitats/wetland.jpg',
    alt: 'Cattails in front of a marsh covered with water plants',
    credit: 'Chris Light',
    source: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Cattail_4497.jpg',
    license: 'CC BY-SA 4.0',
  },
  river: {
    file: '/habitats/river.jpg',
    alt: 'A small river winding through a mossy forest',
    credit: 'Ireen Trummer',
    source: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Tarvasj%C3%B5gi.jpg',
    license: 'CC BY-SA 3.0',
  },
  coast: {
    file: '/habitats/coast.jpg',
    alt: 'Beach grass on a sand dune, with the sea behind it',
    credit: 'Dietmar Rabich',
    source: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Nes_(NL),_Strand_--_2026_--_1791.jpg',
    license: 'CC BY-SA 4.0',
  },
  ocean: {
    file: '/habitats/ocean.jpg',
    alt: 'A big wave breaking over rocks in the open sea',
    credit: 'Thomas Fuhrmann',
    source: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Waves_of_Luputhana_11.jpg',
    license: 'CC BY-SA 4.0',
  },
  desert: {
    file: '/habitats/desert.jpg',
    alt: 'A saguaro cactus among desert shrubs, with mountains behind',
    credit: 'dconvertini',
    source: 'Wikimedia Commons',
    sourceUrl:
      'https://commons.wikimedia.org/wiki/File:Saguaro_National_Park,_Arizona,_US_2024-5_1.jpg',
    license: 'CC BY-SA 2.0',
  },
  rock: {
    file: '/habitats/rock.jpg',
    alt: 'A slope covered with loose gray rocks',
    credit: 'ShenandoahNPS',
    source: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Talus_Slopes_(30890492578).jpg',
    license: 'Public domain',
  },
  meadow: {
    file: '/habitats/meadow.jpg',
    alt: 'Pink wildflowers in front of a misty meadow and trees',
    credit: 'Rhododendrites',
    source: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Meadow_in_the_Smoky_Mountains_(41665h).jpg',
    license: 'CC BY-SA 4.0',
  },
  sky: {
    file: '/habitats/sky.jpg',
    alt: 'White clouds in a deep blue sky',
    credit: 'Dmitry Makeev',
    source: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Cumulus_clouds_in_Russia._img_068.jpg',
    license: 'CC BY-SA 4.0',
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
