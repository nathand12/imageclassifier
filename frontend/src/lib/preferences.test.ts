import { beforeEach, expect, it } from 'vitest'
import { DEFAULTS, getPreferences, setPreferences } from './preferences'

const KEY = 'fieldguide.preferences.v1'
beforeEach(() => localStorage.clear())

it('starts with the defaults and keeps a change', () => {
  expect(getPreferences()).toEqual(DEFAULTS)
  setPreferences({ pageSize: 96 })
  expect(getPreferences()).toEqual({ ...DEFAULTS, pageSize: 96 })
})

it('gives the same object until something changes', () => {
  expect(getPreferences()).toBe(getPreferences())
})

it('ignores garbage, unknown names and values of the wrong kind', () => {
  localStorage.setItem(KEY, '{broken')
  expect(getPreferences()).toEqual(DEFAULTS)
  localStorage.setItem(KEY, '{"pageSize":"many","motion":false,"other":1}')
  expect(getPreferences()).toEqual({ ...DEFAULTS, motion: false })
})
