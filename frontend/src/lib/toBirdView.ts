// Raw Bird (API) -> BirdView (what the bird page shows). Spec sections 4.3 and 8.
// Missing data becomes null or an empty array, so the cards can hide those rows.

import type { Bird, BirdPhoto, ImageCredit } from '../types/api'
import type { BirdView, CreditedImage, PlumageRow } from '../types/view'
import { getBirdTheme, getColorKey } from './colors'
import {
  capitalizeFirst,
  describeDiet,
  formatDays,
  formatLength,
  formatPopulation,
  formatTrend,
  formatWeight,
  formatYears,
} from './format'
import { getHabitat } from './habitats'
import { foundIn } from './places'
import { canShowImage, licenseLabel, licenseUrl } from './photoLicense'

// An empty or blank string counts as missing.
function textOrNull(text: string | null | undefined): string | null {
  return text && text.trim() ? text.trim() : null
}

// The source name for a map, taken from the page address.
function sourceFromPage(page: string | null): string | null {
  if (!page) return null
  try {
    const host = new URL(page).hostname
    return host === 'commons.wikimedia.org' ? 'Wikimedia Commons' : host.replace(/^www\./, '')
  } catch {
    return null
  }
}

function toRangeMap(map: ImageCredit | null): CreditedImage | null {
  if (!map || !map.url || !canShowImage(map.license, map.credit)) return null
  return {
    url: map.url,
    pageUrl: textOrNull(map.page),
    credit: textOrNull(map.credit),
    source: sourceFromPage(map.page),
    licenseLabel: licenseLabel(map.license),
    licenseUrl: licenseUrl(map.license),
  }
}

// iNaturalist keeps every photo in several sizes; "medium" is 500 px and "large" is 1024.
function largeUrl(url: string): string | undefined {
  const large = url.replace(/\/medium\.(\w+)$/, '/large.$1')
  return large === url ? undefined : large
}

// One photo, or null when its license is not allowed (or it has no address).
export function toCreditedPhoto(photo: BirdPhoto | null | undefined): CreditedImage | null {
  if (!photo || !photo.url || !canShowImage(photo.license, photo.credit)) return null
  return {
    url: photo.url,
    largeUrl: largeUrl(photo.url),
    thumbUrl: textOrNull(photo.thumb_url) ?? undefined,
    pageUrl: textOrNull(photo.page),
    credit: textOrNull(photo.credit),
    source: textOrNull(photo.source),
    licenseLabel: licenseLabel(photo.license ?? ''),
    licenseUrl: licenseUrl(photo.license ?? ''),
    ...(photo.sex === 'male' || photo.sex === 'female' ? { sex: photo.sex } : {}),
    ...(photo.life_stage === 'juvenile' ? { juvenile: true } : {}),
  }
}

// The photos of a bird that may be shown. Data without a `photos` list uses the single image_* photo.
function toPhotos(media: Bird['media']): CreditedImage[] {
  const list: BirdPhoto[] = media.photos?.length
    ? media.photos
    : media.image_url
      ? [
          {
            url: media.image_url,
            thumb_url: null,
            page: media.image_page,
            license: media.image_license,
            credit: media.image_credit,
            source: media.image_source,
          },
        ]
      : []
  return list.map(toCreditedPhoto).filter((photo): photo is CreditedImage => photo !== null)
}

function toPlumage(plumage: Bird['appearance']['plumage']): PlumageRow[] {
  if (!plumage) return [] // 38 of the 854 real records have no plumage object at all
  const rows: { label: PlumageRow['label']; text: string | null }[] = [
    { label: 'Adult', text: textOrNull(plumage.adult) },
    { label: 'Male', text: textOrNull(plumage.adult_male) },
    { label: 'Female', text: textOrNull(plumage.adult_female) },
    { label: 'Juvenile', text: textOrNull(plumage.juvenile) },
  ]
  return rows.filter((row): row is PlumageRow => row.text !== null)
}

// "About 3.4 eggs per clutch", "Eggs hatch in about 13 days", ...
function toLifeLines(ecology: Bird['ecology']): string[] {
  const lines: string[] = []
  if (ecology.clutch_size !== null) {
    const eggs = Number(ecology.clutch_size.toFixed(1))
    lines.push(`About ${eggs} ${eggs === 1 ? 'egg' : 'eggs'} per clutch`)
  }
  if (ecology.clutches_per_year !== null) {
    const clutches = Number(ecology.clutches_per_year.toFixed(1))
    lines.push(`About ${clutches} ${clutches === 1 ? 'clutch' : 'clutches'} a year`)
  }
  if (ecology.incubation_days !== null)
    lines.push(`Eggs hatch in ${formatDays(ecology.incubation_days)}`)
  if (ecology.fledging_days !== null) {
    lines.push(`Chicks leave the nest after ${formatDays(ecology.fledging_days)}`)
  }
  if (ecology.max_lifespan_years !== null) {
    lines.push(`Lives up to ${formatYears(ecology.max_lifespan_years)}`)
  }
  return lines
}

function toConservation(conservation: Bird['conservation']): string | null {
  const { iucn_status: code, iucn_status_label: label } = conservation
  if (label && code) return `${label} (${code})`
  return label ?? code ?? null
}

export function toBirdView(bird: Bird): BirdView {
  const colors = bird.appearance.colors
  const photos = toPhotos(bird.media)
  const habitats = [
    getHabitat(bird.habitat.primary, bird.habitat.density),
    ...(bird.habitat.also ?? []).map((name) => getHabitat(name)),
  ]
  const taxonomy = [bird.taxonomy.order, bird.taxonomy.family, bird.taxonomy.genus].filter(Boolean)

  return {
    id: bird.id,
    commonName: textOrNull(bird.common_name) ?? bird.scientific_name,
    scientificName: bird.scientific_name,
    familyCommon: textOrNull(bird.taxonomy.family_common),
    colorKey: getColorKey(colors),
    theme: getBirdTheme(colors, bird.id),
    photo: photos[0] ?? null,
    photos,

    fieldMarks: bird.appearance.field_marks.filter((mark) => mark.trim()).map(capitalizeFirst),
    plumage: toPlumage(bird.appearance.plumage),
    summary: textOrNull(bird.appearance.summary),

    size: {
      length: formatLength(bird.size.length_cm),
      wingspan: formatLength(bird.size.wingspan_cm),
      weight: formatWeight(bird.size.mass_g),
      estimated: bird.size.measurements_inferred_from_relative,
    },
    diet: {
      line: describeDiet(bird.ecology.trophic_level, bird.ecology.diet),
      notes: textOrNull(bird.ecology.diet_notes),
    },
    range: {
      migration: textOrNull(bird.range.migration),
      habitatText: textOrNull(bird.habitat.description),
      summary: textOrNull(bird.range.summary),
      foundIn: foundIn(Object.keys(bird.range.states ?? {})),
      map: toRangeMap(bird.range.range_map),
    },
    status: {
      conservation: toConservation(bird.conservation),
      population: formatPopulation(
        bird.population.estimate,
        bird.population.estimate_ci95,
        bird.population.estimate_scope,
      ),
      trend: formatTrend(bird.population.trend),
    },
    life: toLifeLines(bird.ecology),
    habitats,
    taxonomyLine: taxonomy.length > 0 ? taxonomy.join(' · ') : null,
    sources: bird.sources.map((source) => ({
      name: source.name,
      url: source.record_url || source.url,
      license: source.license,
    })),
  }
}
