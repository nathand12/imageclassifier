import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp, signInTestUser } from '../test/renderApp'

const minimize = vi.fn(async () => {})
const toggleMaximize = vi.fn(async () => {})
const close = vi.fn(async () => {})
let tellFilled: (filled: boolean) => void = () => {}

beforeEach(() => {
  vi.clearAllMocks()
  window.birdWindow = {
    minimize,
    toggleMaximize,
    close,
    isFilled: async () => false,
    onFilled: (listener) => {
      tellFilled = listener
      return () => {}
    },
  }
})
afterEach(() => {
  delete window.birdWindow
})

describe('window buttons', () => {
  it('minimize, maximize and close the desktop window', async () => {
    signInTestUser()
    const user = userEvent.setup()
    renderApp('/settings')
    await screen.findByRole('heading', { name: 'Settings' }) // not the frame shown while loading
    const buttons = within(screen.getByRole('group', { name: 'Window' }))
    await user.click(buttons.getByRole('button', { name: 'Minimize' }))
    await user.click(buttons.getByRole('button', { name: 'Maximize' }))
    await user.click(buttons.getByRole('button', { name: 'Close window' }))
    expect(minimize).toHaveBeenCalledOnce()
    expect(toggleMaximize).toHaveBeenCalledOnce()
    expect(close).toHaveBeenCalledOnce()

    act(() => tellFilled(true))
    expect(buttons.getByRole('button', { name: 'Restore' })).toBeInTheDocument()
  })

  it('are there before signing in', async () => {
    renderApp('/login')
    expect(await screen.findByRole('group', { name: 'Window' })).toBeInTheDocument()
  })

  it('are not there in a browser', async () => {
    delete window.birdWindow
    renderApp('/login')
    await screen.findByRole('navigation', { name: 'Sections' })
    expect(screen.queryByRole('group', { name: 'Window' })).toBeNull()
  })
})
