import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { renderApp, signInTestUser } from '../../test/renderApp'
import { MySightings } from './MySightings'

describe('MySightings', () => {
  it('lists the birds, newest sighting first, with first-seen date and count', async () => {
    signInTestUser()
    renderApp('/sightings')
    expect(
      await screen.findByRole('heading', { level: 1, name: /^My sightings · 2 of \d+ birds$/ }),
    ).toBeInTheDocument()
    const cards = screen.getAllByRole('article')
    // The cardinal was seen most recently (2027-01-22).
    expect(cards[0]).toHaveTextContent('Northern Cardinal')
    expect(cards[0]).toHaveTextContent('seen 2×')
    expect(cards[1]).toHaveTextContent('American Robin')
    expect(cards[1]).toHaveTextContent('First seen Jan 18, 2027')
    expect(within(cards[1]).getByRole('link')).toHaveAttribute('href', '/birds/turdus_migratorius')
  })

  it('sorts the birds and finds one by its name', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/sightings')
    await user.selectOptions(await screen.findByLabelText('Sort by'), 'Name, A to Z')
    expect(screen.getAllByRole('article')[0]).toHaveTextContent('American Robin')
    await user.type(within(screen.getByRole('main')).getByLabelText('Find a bird'), 'card')
    expect(screen.getAllByRole('article')).toHaveLength(1)
    await user.type(within(screen.getByRole('main')).getByLabelText('Find a bird'), 'zzz')
    await user.click(screen.getByRole('button', { name: 'Show all' }))
    expect(screen.getAllByRole('article')).toHaveLength(2)
  })

  it('shows the empty state with links to Identify and Browse', () => {
    render(
      <MemoryRouter>
        <MySightings sightings={{}} loaded total={null} />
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
        <MySightings sightings={{}} loaded={false} total={null} />
      </MemoryRouter>,
    )
    expect(screen.getByTestId('placeholder-blocks')).toBeInTheDocument()
    expect(screen.queryByText('No sightings yet.')).not.toBeInTheDocument()
  })
})
