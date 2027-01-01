// The checklist of the Spotted page: birds by family, and how many of each are spotted.

import type { BirdSummary } from '../types/api'
import type { Sightings } from '../types/view'

export type SpottedView = 'all' | 'spotted' | 'left'

export type SpottedFamily = {
  name: string
  spotted: number // of the whole family, whatever the view shows
  total: number
  birds: BirdSummary[] // those the view shows: the spotted ones first, then by name
}

// Families with the most spotted birds come first. A family with nothing to show is left out.
export function spottedFamilies(
  birds: BirdSummary[],
  sightings: Sightings,
  view: SpottedView,
  words: string,
): SpottedFamily[] {
  const families = new Map<string, BirdSummary[]>()
  for (const bird of birds) {
    const name = bird.family_common || 'Other birds'
    families.set(name, [...(families.get(name) ?? []), bird])
  }
  const isSpotted = (bird: BirdSummary) => bird.id in sightings
  const wanted = words.trim().toLowerCase()

  return [...families]
    .map(([name, members]) => {
      const shown = members.filter(
        (bird) =>
          (view === 'all' || isSpotted(bird) === (view === 'spotted')) &&
          (name.toLowerCase().includes(wanted) || bird.common_name.toLowerCase().includes(wanted)),
      )
      return {
        name,
        spotted: members.filter(isSpotted).length,
        total: members.length,
        birds: [...shown.filter(isSpotted), ...shown.filter((bird) => !isSpotted(bird))],
      }
    })
    .filter((family) => family.birds.length > 0)
    .sort((a, b) => b.spotted - a.spotted || a.name.localeCompare(b.name))
}
