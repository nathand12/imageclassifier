import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp, signInTestUser } from '../../test/renderApp'

describe('Browse', () => {
  it('shows the bird count in the header and a card that links to the bird', async () => {
    signInTestUser()
    renderApp('/')
    const header = await screen.findByRole('heading', { level: 1, name: /^Browse · \d+ birds$/ })
    expect(header).toBeInTheDocument()
    const robin = (await screen.findByText('American Robin')).closest('a')
    expect(robin).toHaveAttribute('href', '/birds/turdus_migratorius')
    expect(within(robin as HTMLElement).getByText('Turdus migratorius')).toBeInTheDocument()
    expect(within(robin as HTMLElement).getByText('seen 2×')).toBeInTheDocument()
  })

  it('shows the photo on the card of a bird with an allowed photo', async () => {
    signInTestUser()
    renderApp('/?q=Photo Bird')
    const img = await screen.findByAltText('Photo Bird (test data)')
    expect(img).toHaveAttribute('loading', 'lazy')
    expect(img.closest('a')).toHaveAttribute('href', '/birds/test_cc0_photo_bird')
    expect(
      within(img.closest('a') as HTMLElement).getByText('Test Photographer'),
    ).toBeInTheDocument()
  })

  it('shows no photo on a card whose photo license is blocked', async () => {
    signInTestUser()
    renderApp('/?q=robin')
    await screen.findByRole('heading', { level: 1, name: "1 result for 'robin'" })
    expect(screen.queryByAltText('American Robin')).not.toBeInTheDocument() // cc-by-nc is blocked
  })

  it('filters by the search text in the address', async () => {
    signInTestUser()
    renderApp('/?q=robin')
    expect(
      await screen.findByRole('heading', { level: 1, name: "1 result for 'robin'" }),
    ).toBeInTheDocument()
    const main = screen.getByRole('main')
    expect(within(main).getAllByRole('link', { name: /robin/i })).toHaveLength(1)
  })

  it('filters by habitat', async () => {
    signInTestUser()
    renderApp('/?habitat=Wetland')
    const header = await screen.findByRole('heading', { level: 1, name: /results in Wetland$/ })
    expect(header).toBeInTheDocument()
    expect(screen.queryByText('American Robin')).not.toBeInTheDocument()
  })

  it('the dashboard habitat filter narrows the list and keeps the search text', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/?q=a')
    await screen.findByRole('heading', { level: 1, name: /for 'a'$/ })
    await user.selectOptions(screen.getByLabelText('Habitat'), 'Wetland')
    expect(
      await screen.findByRole('heading', { level: 1, name: /for 'a' in Wetland$/ }),
    ).toBeInTheDocument()
  })

  it('the habitat filter shows on Browse only', async () => {
    signInTestUser()
    renderApp('/sightings')
    expect(await screen.findByLabelText('Find a bird')).toBeInTheDocument()
    expect(screen.queryByLabelText('Habitat')).not.toBeInTheDocument()
  })

  it('Load more appends the next page', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/')
    await screen.findByText('American Robin')
    const before = within(screen.getByRole('main')).getAllByRole('link').length
    await user.click(screen.getByRole('button', { name: 'Load more' }))
    await screen.findByText('Photo Bird (test data)')
    expect(within(screen.getByRole('main')).getAllByRole('link').length).toBeGreaterThan(before)
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument()
  })

  it('shows no results and clears the search', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/?q=xyzzy')
    expect(await screen.findByText("No birds match 'xyzzy'.")).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(await screen.findByText('American Robin')).toBeInTheDocument()
  })
})
