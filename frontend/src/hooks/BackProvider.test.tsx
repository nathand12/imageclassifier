import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderApp, signInTestUser } from '../test/renderApp'

const header = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name })
const back = (to: string) => screen.findByRole('button', { name: `Back to ${to}` })

beforeEach(signInTestUser)

describe('the Back button', () => {
  it('returns to the page before, with its filter', async () => {
    const user = userEvent.setup()
    renderApp('/photos')
    await header('My photos · 4')
    expect(screen.queryByRole('button', { name: /^Back/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: /^Spotted/ }))
    await header('My photos · 2')
    await user.click(screen.getByRole('link', { name: /^Photo notes/ }))
    await header(/^Photo notes · /) // loaded
    await user.click(await back('My photos'))
    await header('My photos · 2')
    expect(screen.getByRole('button', { name: /^Spotted/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: /^Back/ })).toBeNull()
  })

  it('goes through several pages one by one', async () => {
    const user = userEvent.setup()
    renderApp('/')
    await header(/^Browse/)
    await user.click(screen.getByRole('link', { name: 'SETTINGS' }))
    await header('Settings')
    await user.click(screen.getByRole('link', { name: 'MY PHOTOS' }))
    await user.click(await back('Settings'))
    await user.click(await back('Browse'))
    await header(/^Browse/)
  })

  it('leads to the list when the app was opened on one photo or bird', async () => {
    const user = userEvent.setup()
    renderApp('/photos/1')
    await header(/^Photo notes · /) // loaded
    await user.click(await back('My photos'))
    await header('My photos · 4')
  })
})
