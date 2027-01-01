import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ROBIN, TEST_BIRDS } from '../mocks/fixtures/birds'
import type { Bird } from '../types/api'
import { toBirdView } from './toBirdView'

describe('toBirdView', () => {
  it('gives no plumage rows when the record has no plumage object', () => {
    const bird: Bird = { ...ROBIN, appearance: { ...ROBIN.appearance, plumage: null } }
    expect(toBirdView(bird).plumage).toEqual([])
  })

  // The real records have gaps the fixtures do not: every one of them must still open.
  it('maps every bird in species-data without throwing', () => {
    const file = JSON.parse(readFileSync('../species-data/output/species_info.json', 'utf8')) as {
      species: Bird[]
    }
    const birds = file.species
    expect(birds.length).toBeGreaterThan(800)
    const broken = birds.filter((bird) => {
      try {
        toBirdView(bird)
        return false
      } catch {
        return true
      }
    })
    expect(broken.map((bird) => bird.id)).toEqual([])
  })

  it('maps the robin', () => {
    const view = toBirdView(ROBIN)
    expect(view.commonName).toBe('American Robin')
    expect(view.theme.pop).toBe('#A3401F')
    expect(view.size.length).toBe('9.1–11 in (23–28 cm)')
    expect(view.size.weight).toBe('2.8 oz (78.5 g)')
    expect(view.diet.line).toBe('Mostly insects and other invertebrates')
    expect(view.status.conservation).toBe('Least Concern (LC)')
    expect(view.status.population).toBe('About 561 million worldwide')
    expect(view.status.trend).toBe('Stable, +0.07% a year (1966–2023)')
    expect(view.habitats[0].name).toBe('open forest')
    expect(view.fieldMarks[0]).toBe('White eye arcs')
    expect(view.plumage.map((p) => p.label)).toEqual(['Adult', 'Female', 'Juvenile'])
    expect(view.life).toContain('Lives up to 17 years')
    expect(view.taxonomyLine).toBe('Passeriformes · Turdidae · Turdus')
  })

  it('writes one egg in the singular', () => {
    const bird: Bird = { ...ROBIN, ecology: { ...ROBIN.ecology, clutch_size: 1.02 } }
    expect(toBirdView(bird).life[0]).toBe('About 1 egg per clutch')
  })

  it('blocks the robin photo (cc-by-nc) but shows its CC BY-SA range map', () => {
    const view = toBirdView(ROBIN)
    expect(view.photo).toBeNull()
    expect(view.range.map?.licenseLabel).toBe('CC BY-SA')
    expect(view.range.map?.licenseUrl).toBe('https://creativecommons.org/licenses/by-sa/4.0/')
    expect(view.range.map?.source).toBe('Wikimedia Commons')
  })

  it('maps every test bird without errors; the all-null bird has nothing to show', () => {
    const views = TEST_BIRDS.map(toBirdView)
    const empty = views.find((v) => v.id === 'test_all_null_bird')!
    expect(empty.photo).toBeNull()
    expect(empty.summary).toBeNull()
    expect(empty.size).toEqual({ length: null, wingspan: null, weight: null, estimated: false })
    expect(empty.life).toEqual([])
    expect(empty.status).toEqual({ conservation: null, population: null, trend: null })
    expect(empty.colorKey).toEqual([])
    expect(empty.habitats[0].photoId).toBe('sky')
    expect(JSON.stringify(empty)).not.toMatch(/null null|undefined|NaN/)
  })

  it('shows the cc0 photo with its credit', () => {
    const view = toBirdView(TEST_BIRDS.find((b) => b.id === 'test_cc0_photo_bird')!)
    expect(view.photo?.credit).toBe('Test Photographer')
    expect(view.photo?.licenseLabel).toBe('CC0 (public domain)')
  })

  it('keeps only the allowed photos, best first, with a thumbnail when given', () => {
    const view = toBirdView(TEST_BIRDS.find((b) => b.id === 'test_cc0_photo_bird')!)
    expect(view.photos).toHaveLength(3) // the cc-by-nc one is left out
    expect(view.photos[0].thumbUrl).toBeDefined()
    expect(view.photos[1].thumbUrl).toBeUndefined()
    expect(view.photos.map((p) => [p.sex, p.juvenile])).toEqual([
      [undefined, undefined],
      ['male', undefined],
      ['male', true],
    ])
    expect(view.photos[1].licenseLabel).toBe('CC BY-SA')
    expect(view.photos[1].licenseUrl).toBe('https://creativecommons.org/licenses/by-sa/4.0/')
  })

  it('falls back to the image_* fields when the record has no photos list', () => {
    const base = TEST_BIRDS.find((b) => b.id === 'test_cc0_photo_bird')!
    const old = { ...base, media: { ...base.media, photos: undefined } }
    const view = toBirdView(old)
    expect(view.photos).toHaveLength(1)
    expect(view.photos[0].credit).toBe('Test Photographer')
  })
})
