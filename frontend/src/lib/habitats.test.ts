import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { HABITAT_PHOTOS, HABITAT_ROWS, getHabitat, hasUsablePhoto } from './habitats'
import { canShowImage } from './photoLicense'

describe('getHabitat', () => {
  const table: [string, string, string][] = [
    ['Forest', 'forest', 'forest'],
    ['Woodland', 'woodland', 'forest'],
    ['Shrubland', 'shrubland', 'shrubland'],
    ['Grassland', 'grassland', 'grassland'],
    ['Wetland', 'wetland', 'wetland'],
    ['Riverine', 'river', 'river'],
    ['Coastal', 'coast', 'coast'],
    ['Marine', 'ocean', 'ocean'],
    ['Desert', 'desert', 'desert'],
    ['Rock', 'rocky ground', 'rock'],
    ['Human Modified', 'open country', 'meadow'],
  ]

  it.each(table)('maps %s to label %s and photo %s', (value, label, photoId) => {
    const habitat = getHabitat(value)
    expect(habitat.label).toBe(label)
    expect(habitat.photoId).toBe(photoId)
  })

  it('ignores case and surrounding spaces', () => {
    expect(getHabitat('  fOREST ').photoId).toBe('forest')
  })

  it('gives the sky photo and no label for unknown or null', () => {
    expect(getHabitat('Tundra')).toEqual({ photoId: 'sky', label: null, name: null })
    expect(getHabitat(null)).toEqual({ photoId: 'sky', label: null, name: null })
  })

  it('puts the density word before the label', () => {
    expect(getHabitat('Forest', 'open').name).toBe('open forest')
    expect(getHabitat('Forest', 'semi-open').name).toBe('semi-open forest')
    expect(getHabitat('Human Modified', 'open').name).toBe('open country')
  })

  it('has a photo entry for every id used by the table', () => {
    for (const row of HABITAT_ROWS) expect(HABITAT_PHOTOS[row.photoId].file).toMatch(/\.jpg$/)
    expect(HABITAT_PHOTOS.sky.alt).not.toBe('')
  })
})

describe('hasUsablePhoto', () => {
  it('is false without a credit', () => {
    expect(hasUsablePhoto(HABITAT_PHOTOS.forest)).toBe(true)
    expect(hasUsablePhoto({ ...HABITAT_PHOTOS.forest, credit: '' })).toBe(false)
  })

  it('has a file, a credit, a source page and an allowed license for every habitat', () => {
    for (const [id, photo] of Object.entries(HABITAT_PHOTOS)) {
      expect(existsSync(`public${photo.file}`), id).toBe(true)
      expect(canShowImage(photo.license, photo.credit), id).toBe(true)
      expect(photo.sourceUrl, id).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/)
    }
  })
})
