import type { BirdTag, GroupBird, PhotoSummary } from '../types/api'

export type BirdName = { id: string; name: string }

// The names to choose from when photos of one bird each have different ones, else none.
export function differentNames(photos: PhotoSummary[]): BirdName[] {
  const names = new Map<string, string>()
  for (const { birds } of photos) {
    if (birds.length > 1) return []
    for (const bird of birds) if (bird.species_id) names.set(bird.species_id, bird.name)
  }
  return names.size > 1 ? [...names].map(([id, name]) => ({ id, name })) : []
}

const isUnsure = (bird: BirdTag) =>
  bird.needs_review && bird.review_status === 'UNREVIEWED' && !bird.from_group

const keyOf = (bird: BirdTag) => bird.species_id ?? bird.name

// Every species on these photos: the sure ones first, and what is on most photos first. The backend
// does the same for the cards of My photos.
export function birdsOn(photos: PhotoSummary[]): GroupBird[] {
  const found = new Map<string, GroupBird & { photos: number }>()
  for (const { birds } of photos) {
    for (const key of new Set(birds.map(keyOf))) {
      const same = birds.filter((bird) => keyOf(bird) === key)
      const old = found.get(key)
      found.set(key, {
        name: old?.name ?? same[0].name,
        species_id: same[0].species_id,
        colors: same[0].colors,
        count: Math.max(old?.count ?? 0, same.length),
        unsure: same.every(isUnsure) && (old?.unsure ?? true),
        photos: (old?.photos ?? 0) + 1,
      })
    }
  }
  return [...found.values()]
    .sort(
      (a, b) =>
        Number(a.unsure) - Number(b.unsure) || b.photos - a.photos || a.name.localeCompare(b.name),
    )
    .map(({ name, species_id, colors, count, unsure }) => ({
      name,
      species_id,
      colors,
      count,
      unsure,
    }))
}

// "Mallard, American Coot + 3 to check". Guesses are only named when there is nothing better.
export function groupTitle(birds: GroupBird[]): string {
  const sure = birds.filter((bird) => !bird.unsure)
  const open = birds.length - sure.length
  if (birds.length === 0) return 'No bird'
  if (sure.length > 0) {
    return sure.map((bird) => bird.name).join(', ') + (open > 0 ? ` + ${open} to check` : '')
  }
  const guesses = birds.slice(0, 3).map((bird) => bird.name)
  return `Maybe ${guesses.join(', ')}${open > 3 ? ` + ${open - 3} more` : ''}`
}
