// Raw Bird (API) -> BirdView (what the bird page shows). Spec sections 4.3 and 8.
// Missing data becomes null or an empty array, so the cards can hide those rows.

import type { Bird, ImageCredit } from '../types/api'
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

function toPhoto(media: Bird['media']): CreditedImage | null {
  if (!media.image_url || !canShowImage(media.image_license, media.image_credit)) return null
  return {
    url: media.image_url,
    pageUrl: textOrNull(media.image_page),
    credit: textOrNull(media.image_credit),
    source: textOrNull(media.image_source),
    licenseLabel: licenseLabel(media.image_license ?? ''),
    licenseUrl: licenseUrl(media.image_license ?? ''),
  }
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
  if (ecology.clutch_size !== null)
    lines.push(`About ${Number(ecology.clutch_size.toFixed(1))} eggs per clutch`)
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
  const habitat = getHabitat(bird.habitat.primary, bird.habitat.density)
  const taxonomy = [bird.taxonomy.order, bird.taxonomy.family, bird.taxonomy.genus].filter(Boolean)

  return {
    id: bird.id,
    commonName: textOrNull(bird.common_name) ?? bird.scientific_name,
    scientificName: bird.scientific_name,
    familyCommon: textOrNull(bird.taxonomy.family_common),
    colorKey: getColorKey(colors),
    theme: getBirdTheme(colors),
    photo: toPhoto(bird.media),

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
      map: toRangeMap(bird.range.range_map),
    },
    status: {
      conservation: toConservation(bird.conservation),
      population: formatPopulation(bird.population.estimate, bird.population.estimate_scope),
      trend: formatTrend(bird.population.trend),
    },
    life: toLifeLines(bird.ecology),
    habitats: [{ photoId: habitat.photoId, label: habitat.label, name: habitat.name }],
    taxonomyLine: taxonomy.length > 0 ? taxonomy.join(' · ') : null,
    sources: bird.sources.map((source) => ({
      name: source.name,
      url: source.record_url || source.url,
      license: source.license,
    })),
  }
}
