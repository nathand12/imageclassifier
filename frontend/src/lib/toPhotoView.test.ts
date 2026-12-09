import { describe, expect, it } from 'vitest'
import { buildSeedPhotos } from '../mocks/seed'
import type { PhotoSummary } from '../types/api'
import { getStatusWord, toPhotoCardView, toPhotoView } from './toPhotoView'

const summary = (over: Partial<PhotoSummary>): PhotoSummary => ({
  id: 1,
  original_name: 'a.jpg',
  uploaded_at: '2027-01-20T18:04:11Z',
  status: 'CLASSIFIED',
  bird_count: 1,
  common_name: 'American Robin',
  species_id: 'turdus_migratorius',
  colors: { primary: ['brown'], accent: ['orange'] },
  review_status: 'UNREVIEWED',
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
    expect(view.detections[0].theme.pop).toBe('#B5501A')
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
  it('follows the rule of API.md 4.1 in order', () => {
    expect(getStatusWord(summary({ status: 'FAILED', bird_count: 0 }))).toBe("Didn't finish")
    expect(getStatusWord(summary({ bird_count: 0, review_status: null }))).toBe('No bird')
    expect(getStatusWord(summary({}))).toBe('Needs review')
    expect(getStatusWord(summary({ review_status: 'CONFIRMED' }))).toBe('Spotted')
    expect(getStatusWord(summary({ review_status: 'CORRECTED' }))).toBe('Spotted')
  })

  it('builds a card with a dot and "+2 more"', () => {
    const card = toPhotoCardView(summary({ bird_count: 3 }))
    expect(card.moreCount).toBe(2)
    expect(card.dot).toBe('#B5501A')
    expect(card.thumbUrl).toBe('/api/photos/1/thumb')
    expect(toPhotoCardView(summary({ colors: null })).dot).toBeNull()
  })
})
