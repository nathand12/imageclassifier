import { describe, expect, it } from 'vitest'
import { buildSeedPhotos } from '../mocks/seed'
import type { BirdTag, PhotoSummary } from '../types/api'
import { getStatusWord, toPhotoCardView, toPhotoView } from './toPhotoView'

const tag = (id: number, over: Partial<BirdTag> = {}): BirdTag => ({
  detection_id: id,
  species_id: 'turdus_migratorius',
  name: 'American Robin',
  box: { x1: 0, y1: 0, x2: 100, y2: 100 },
  colors: { primary: ['brown'], accent: ['orange'] },
  review_status: 'UNREVIEWED',
  needs_review: false,
  ...over,
})
const jay = (id: number, over: Partial<BirdTag> = {}) =>
  tag(id, { species_id: 'cyanocitta_stelleri', name: "Steller's Jay", ...over })

const summary = (over: Partial<PhotoSummary>): PhotoSummary => ({
  group_size: 1,
  id: 1,
  original_name: 'a.jpg',
  uploaded_at: '2027-01-20T18:04:11Z',
  taken_at: null,
  place: null,
  width: 4000,
  height: 3000,
  status: 'CLASSIFIED',
  bird_count: 1,
  common_name: 'American Robin',
  species_id: 'turdus_migratorius',
  colors: { primary: ['brown'], accent: ['orange'] },
  review_status: 'UNREVIEWED',
  birds: [tag(1)],
  ...over,
})

describe('toPhotoView', () => {
  it('numbers the birds and gives each name, percent, state word and theme', () => {
    const view = toPhotoView(buildSeedPhotos()[1])
    expect(view.detections.map((d) => d.number)).toEqual([1, 2, 3])
    expect(view.detections[0].name).toBe('American Robin')
    expect(view.detections[0].percent).toBe(94)
    expect(view.detections[0].stateWord).toBe('Confident')
    expect(view.detections[1].stateWord).toBe('Check this one')
    expect(view.detections[1].guesses).toHaveLength(5)
    expect(view.detections[0].theme.pop).toBe('#A3401F')
    expect(view.fileUrl).toBe('/api/photos/2/file')
    expect(view.failed).toBe(false)
  })

  it('marks a failed photo and a photo with no birds', () => {
    const photos = buildSeedPhotos()
    expect(toPhotoView(photos[3]).failed).toBe(true)
    expect(toPhotoView(photos[2]).detections).toEqual([])
  })

  it('uses the confirmed species name over the best guess', () => {
    const photo = buildSeedPhotos()[0]
    const detection = photo.detections[0]
    detection.confirmed = {
      species_id: 'x',
      common_name: 'Corrected Bird',
      scientific_name: 'Y z',
      colors: { primary: ['blue'], accent: [] },
    }
    detection.confirmed_species = 'x'
    const view = toPhotoView(photo).detections[0]
    expect(view.name).toBe('Corrected Bird')
    expect(view.speciesId).toBe('x')
    expect(view.theme.pop).toBe('#2F6BB0')
  })
})

describe('status word', () => {
  it('asks for a review only when the model was unsure and nobody looked', () => {
    const word = (over: Partial<PhotoSummary>) => getStatusWord(summary(over))
    expect(word({ status: 'PENDING', birds: [] })).toBe('Identifying…')
    expect(word({ status: 'FAILED', birds: [] })).toBe("Didn't finish")
    expect(word({ birds: [] })).toBe('No bird')
    expect(word({ birds: [], too_blurry: 1 })).toBe('Too blurry')
    expect(word({})).toBe('Spotted')
    expect(word({ birds: [tag(1), tag(2, { needs_review: true })] })).toBe('Needs review')
    expect(word({ birds: [tag(1, { needs_review: true, review_status: 'CONFIRMED' })] })).toBe(
      'Spotted',
    )
  })
})

describe('toPhotoCardView', () => {
  it('lists each species once and prefers the day the photo was taken', () => {
    const card = toPhotoCardView(
      summary({ birds: [tag(1), jay(2), tag(3)], taken_at: '2026-05-01T08:00:00' }),
    )
    expect(card.tags.map((t) => [t.name, t.count])).toEqual([
      ['American Robin', 2],
      ["Steller's Jay", 1],
    ])
    expect(card.tags[0].pop).toBe('#A3401F')
    expect(card.date).toBe('2026-05-01T08:00:00')
    expect(card.thumbUrl).toBe('/api/photos/1/thumb')
    expect(card.href).toBe('/photos/1')
    expect(card.boxes).toEqual([])
  })

  it('boxes the birds of the chosen species and opens the first one', () => {
    const photo = summary({ birds: [tag(1), jay(2), jay(3)] })
    const card = toPhotoCardView(photo, { species: 'cyanocitta_stelleri', q: '' })
    expect(card.boxes.map((b) => b.detectionId)).toEqual([2, 3])
    expect(card.href).toBe('/photos/1?bird=2')
  })

  it('widens the outline of a distant bird around its middle', () => {
    const small = tag(1, { box: { x1: 1000, y1: 1000, x2: 1100, y2: 1500 } })
    const card = toPhotoCardView(summary({ birds: [small] }), { species: null, q: 'robin' })
    expect(card.boxes[0].box).toEqual({ x1: 850, y1: 1000, x2: 1250, y2: 1500 })
  })

  it('boxes the birds a text search names, but not when the text is a place', () => {
    const photo = summary({ birds: [tag(1), jay(2)], place: 'Seattle, Washington' })
    const found = (q: string) =>
      toPhotoCardView(photo, { species: null, q }).boxes.map((b) => b.detectionId)
    expect(found('stellers jays')).toEqual([2])
    expect(found('Seattle')).toEqual([])
  })
})
