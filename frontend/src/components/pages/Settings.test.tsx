import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { getPreferences } from '../../lib/preferences'
import { state } from '../../mocks/state'
import { renderApp, signInTestUser } from '../../test/renderApp'

describe('Settings', () => {
  beforeEach(() => signInTestUser())

  it('saves a choice right away, and Browse follows it', async () => {
    const user = userEvent.setup()
    renderApp('/settings')
    await user.selectOptions(await screen.findByLabelText('Birds per page'), '25 birds')
    await user.selectOptions(screen.getByLabelText('Where you look for birds'), 'Ohio')
    expect(getPreferences()).toMatchObject({ pageSize: 25, home: 'OH' })
    await user.click(screen.getByRole('link', { name: 'BROWSE' }))
    expect(await screen.findByText('Page 1 of 2')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'My area: Ohio' })).toBeInTheDocument()
    expect(state.home).toEqual(['OH'])
  })

  it('shows sizes in the chosen units', async () => {
    const user = userEvent.setup()
    renderApp('/settings')
    await user.selectOptions(
      await screen.findByLabelText('Sizes and weights'),
      'Centimeters and grams',
    )
    expect(getPreferences().units).toBe('metric')
  })

  it('switches bird colors, motion and the text size on the whole page', async () => {
    const user = userEvent.setup()
    renderApp('/settings')
    const root = document.documentElement
    await user.click(await screen.findByLabelText('Fades and slides'))
    await user.click(screen.getByLabelText('Pages take the colors of their bird'))
    await user.selectOptions(screen.getByLabelText('Text size'), '15% larger')
    expect(root.dataset).toMatchObject({ motion: 'off', colors: 'off' })
    expect(root.style.getPropertyValue('--text-size')).toBe('1.15')
  })

  it('keeps the speed on automatic until the user lowers it', async () => {
    const user = userEvent.setup()
    renderApp('/settings')
    const speed = await screen.findByLabelText('Speed for folders')
    expect(speed).toHaveValue('auto')
    await user.selectOptions(speed, 'Light: one photo at a time')
    expect(getPreferences().identifySpeed).toBe('light')
  })

  it('clears the recent birds', async () => {
    const user = userEvent.setup()
    renderApp('/birds/turdus_migratorius')
    const tab = () => screen.queryByRole('link', { name: 'American Robin' })
    await waitFor(() => expect(tab()).toBeInTheDocument())
    await user.click(screen.getByRole('link', { name: 'SETTINGS' }))
    const main = screen.getByRole('main')
    await user.click(within(main).getByRole('button', { name: 'Clear recent birds' }))
    expect(tab()).not.toBeInTheDocument()
  })
})
