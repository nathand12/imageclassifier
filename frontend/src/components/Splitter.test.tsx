import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it } from 'vitest'
import { DEFAULTS, SIDEBAR, getPreferences, setPreferences } from '../lib/preferences'
import { Splitter } from './Splitter'

const width = () => getPreferences().sidebarWidth

beforeEach(() => setPreferences(DEFAULTS))

it('resizes with the arrow keys, within its limits', () => {
  render(<Splitter />)
  const line = screen.getByRole('separator', { name: 'Resize the side panel' })
  fireEvent.keyDown(line, { key: 'ArrowRight' })
  expect(width()).toBe(SIDEBAR.start + 24)
  for (let i = 0; i < 30; i++) fireEvent.keyDown(line, { key: 'ArrowRight' })
  expect(width()).toBe(SIDEBAR.max)
})

it('folds the panel away and brings it back', () => {
  render(<Splitter />)
  const line = screen.getByRole('separator')
  fireEvent.doubleClick(line)
  expect(width()).toBe(0)
  fireEvent.keyDown(line, { key: 'Enter' })
  expect(width()).toBe(SIDEBAR.start)
})
