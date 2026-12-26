import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../../mocks/server'
import { TEST_USER } from '../../mocks/state'
import { renderApp, signInTestUser } from '../../test/renderApp'

describe('accounts', () => {
  it('a wrong password shows the backend sentence', async () => {
    const user = userEvent.setup()
    renderApp('/login')
    await user.type(await screen.findByLabelText('Email'), TEST_USER.email)
    await user.type(screen.getByLabelText('Password'), 'not-the-password')
    await user.click(screen.getByRole('button', { name: 'OPEN THE GUIDE.' }))
    expect(await screen.findByText('Email or password is wrong.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument()
  })

  it('a signed-out visit to any page goes to login, and returns to it after login', async () => {
    const user = userEvent.setup()
    renderApp('/sightings')
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('Email'), TEST_USER.email)
    await user.type(screen.getByLabelText('Password'), TEST_USER.password)
    await user.click(screen.getByRole('button', { name: 'OPEN THE GUIDE.' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'My sightings' }),
    ).toBeInTheDocument()
    expect(screen.getByText(TEST_USER.username)).toBeInTheDocument()
  })

  it('register signs the new user in', async () => {
    const user = userEvent.setup()
    renderApp('/register')
    await user.type(await screen.findByLabelText('Username'), 'newbird')
    await user.type(screen.getByLabelText('Email'), 'newbird@example.com')
    await user.type(screen.getByLabelText('Password'), 'a-long-password-1')
    await user.click(screen.getByRole('button', { name: 'START MY GUIDE.' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Browse' })).toBeInTheDocument()
    expect(screen.getByText('newbird')).toBeInTheDocument()
  })

  it('register shows a taken email', async () => {
    const user = userEvent.setup()
    renderApp('/register')
    await user.type(await screen.findByLabelText('Username'), 'someone')
    await user.type(screen.getByLabelText('Email'), TEST_USER.email)
    await user.type(screen.getByLabelText('Password'), 'a-long-password-1')
    await user.click(screen.getByRole('button', { name: 'START MY GUIDE.' }))
    expect(await screen.findByText('That email is already in use.')).toBeInTheDocument()
  })

  it('register shows the rules, and names each field that breaks one', async () => {
    const user = userEvent.setup()
    renderApp('/register')
    const username = await screen.findByLabelText('Username')
    const password = screen.getByLabelText('Password')
    expect(password).toHaveAccessibleDescription('12 to 72 characters')
    await user.type(username, 'newbird')
    await user.type(screen.getByLabelText('Email'), 'newbird@example.com')
    await user.type(password, 'short')
    await user.click(screen.getByRole('button', { name: 'START MY GUIDE.' }))
    await waitFor(() => expect(password).toBeInvalid())
    expect(password).toHaveAccessibleDescription('Must be between 12 and 72 characters.')
    expect(password).toHaveFocus()
    expect(username).toBeValid()
    expect(screen.queryByText('Some fields are not valid.')).not.toBeInTheDocument()
  })

  it('a log out the server did not do keeps the user signed in and says so', async () => {
    const user = userEvent.setup()
    signInTestUser()
    server.use(http.post('/api/auth/logout', () => HttpResponse.error()))
    renderApp('/')
    await user.click(await screen.findByRole('button', { name: 'Log out' }))
    expect(await screen.findByText(/you are still signed in/)).toBeInTheDocument()
    expect(screen.getByText(TEST_USER.username)).toBeInTheDocument()

    server.resetHandlers()
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument()
  })

  it('log out sends every page back to login', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/')
    await user.click(await screen.findByRole('button', { name: 'Log out' }))
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument(),
    )
  })
})
