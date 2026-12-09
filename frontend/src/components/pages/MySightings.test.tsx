import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { renderApp, signInTestUser } from '../../test/renderApp'
import { MySightings } from './MySightings'

describe('MySightings', () => {
  it('lists the birds, newest sighting first, with first-seen date and count', async () => {
    signInTestUser()
    renderApp('/sightings')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'My sightings · 2 birds' }),
    ).toBeInTheDocument()
    const links = screen.getAllByRole('link', { name: /seen/ })
    // The cardinal was seen most recently (2027-01-22).
    expect(links[0]).toHaveTextContent('Northern Cardinal')
    expect(links[0]).toHaveTextContent('seen 1×')
    expect(links[1]).toHaveTextContent('American Robin')
    expect(links[1]).toHaveTextContent('First seen Jan 19, 2027')
    expect(links[1]).toHaveAttribute('href', '/birds/turdus_migratorius')
  })

  it('shows the empty state with links to Identify and Browse', () => {
    render(
      <MemoryRouter>
        <MySightings sightings={{}} loaded />
      </MemoryRouter>,
    )
    expect(
      screen.getByRole('heading', { level: 1, name: 'My sightings · 0 birds' }),
    ).toBeInTheDocument()
    expect(screen.getByText('No sightings yet.')).toBeInTheDocument()
    expect(
      screen.getByText('Identify a photo, or open a bird and press + when you see one.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Identify a photo' })).toHaveAttribute(
      'href',
      '/identify',
    )
    expect(screen.getByRole('link', { name: 'Browse the birds' })).toHaveAttribute('href', '/')
  })

  it('shows placeholders, not the empty state, until the sightings loaded', () => {
    render(
      <MemoryRouter>
        <MySightings sightings={{}} loaded={false} />
      </MemoryRouter>,
    )
    expect(screen.getByTestId('placeholder-blocks')).toBeInTheDocument()
    expect(screen.queryByText('No sightings yet.')).not.toBeInTheDocument()
  })
})
