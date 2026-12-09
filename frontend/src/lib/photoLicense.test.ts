import { describe, expect, it } from 'vitest'
import {
  canShowImage,
  isAllowedLicense,
  licenseLabel,
  licenseUrl,
  normalizeLicense,
} from './photoLicense'

describe('isAllowedLicense', () => {
  it.each([
    'cc0',
    'CC0 1.0',
    'pd',
    'cc-by',
    'CC BY 4.0',
    'CC BY-SA 4.0',
    'cc-by-sa',
    'public_domain',
  ])('allows %s', (license) => expect(isAllowedLicense(license)).toBe(true))

  it.each(['cc-by-nc', 'cc-by-nc-sa', 'cc-by-nd', 'CC BY-NC 4.0', 'all rights reserved', ''])(
    'blocks %s',
    (license) => expect(isAllowedLicense(license)).toBe(false),
  )

  it('blocks null', () => expect(isAllowedLicense(null)).toBe(false))
})

describe('canShowImage', () => {
  it('needs a credit for cc-by and cc-by-sa', () => {
    expect(canShowImage('cc-by', 'Jane Doe')).toBe(true)
    expect(canShowImage('cc-by', null)).toBe(false)
    expect(canShowImage('CC BY-SA 4.0', '  ')).toBe(false)
    expect(canShowImage('CC BY-SA 4.0', 'Cephas')).toBe(true)
  })

  it('does not need a credit for public domain', () => {
    expect(canShowImage('cc0', null)).toBe(true)
    expect(canShowImage('pd', null)).toBe(true)
  })

  it('blocks everything else', () => {
    expect(canShowImage('cc-by-nc', 'Someone')).toBe(false)
    expect(canShowImage(null, 'Someone')).toBe(false)
  })
})

describe('license names and links', () => {
  it('normalizes', () => {
    expect(normalizeLicense('CC BY-SA 4.0')).toBe('cc-by-sa')
    expect(normalizeLicense('cc0-1.0')).toBe('cc0')
  })

  it('makes readable labels', () => {
    expect(licenseLabel('cc0')).toBe('CC0 (public domain)')
    expect(licenseLabel('cc-by')).toBe('CC BY')
    expect(licenseLabel('CC BY-SA 4.0')).toBe('CC BY-SA')
  })

  it('links only when the version is known', () => {
    expect(licenseUrl('CC BY-SA 4.0')).toBe('https://creativecommons.org/licenses/by-sa/4.0/')
    expect(licenseUrl('CC BY 3.0')).toBe('https://creativecommons.org/licenses/by/3.0/')
    expect(licenseUrl('cc-by')).toBeNull()
    expect(licenseUrl('cc0')).toBeNull()
  })
})
