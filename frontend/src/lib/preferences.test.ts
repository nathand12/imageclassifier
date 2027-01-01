import { beforeEach, expect, it } from 'vitest'
import { DEFAULTS, getPreferences, setPreferences } from './preferences'

const KEY = 'fieldguide.preferences.v1'
beforeEach(() => localStorage.clear())

it('starts with the defaults and keeps a change', () => {
  expect(getPreferences()).toEqual(DEFAULTS)
  setPreferences({ pageSize: 100 })
  expect(getPreferences()).toEqual({ ...DEFAULTS, pageSize: 100 })
})

it('turns a page size from before into the closest one', () => {
  for (const [old, now] of [
    [24, 25],
    [48, 50],
    [96, 100],
  ]) {
    localStorage.setItem(KEY, JSON.stringify({ pageSize: old }))
    expect(getPreferences().pageSize).toBe(now)
  }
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
