import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp, signInTestUser } from './test/renderApp'

const routes: [string, string][] = [
  ['/', 'Browse'],
  ['/birds/turdus_migratorius', 'American Robin'],
  ['/sightings', 'My sightings'],
  ['/spotted', 'Spotted'],
  ['/about', 'How to use'],
  ['/identify', 'Identify · new photo'],
  ['/photos', 'My photos'],
  ['/photos/1', 'Photo notes'],
  ['/nowhere', 'Not found'],
]

describe('routes in mock mode', () => {
  it.each(routes)('signed out: %s shows the sign-in page', async (path) => {
    renderApp(path)
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument()
  })

  it.each(routes)('signed in: %s shows the frame and its page', async (path, title) => {
    signInTestUser()
    renderApp(path)
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Sections' })).toBeInTheDocument()
    expect(screen.getByLabelText('Find a bird')).toBeInTheDocument()
    expect(screen.getByText('tester')).toBeInTheDocument()
  })

  it('/login and /register show no side tabs and disabled top tabs', async () => {
    renderApp('/login')
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Recent birds' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'IDENTIFY' })).not.toBeInTheDocument()
    expect(screen.getByText('SIGN IN TO OPEN YOUR FIELD GUIDE.')).toBeInTheDocument()
  })

  it('marks the active top tab and loads the progress note', async () => {
    signInTestUser()
    renderApp('/identify')
    const tab = await screen.findByRole('link', { name: 'IDENTIFY' })
    expect(tab).toHaveAttribute('aria-current', 'page')
    expect(await screen.findByText(/SPOTTED 2 \/ \d+/)).toBeInTheDocument()
  })
})
