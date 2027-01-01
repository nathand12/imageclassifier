import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { setPreferences } from '../../lib/preferences'
import { renderApp, signInTestUser } from '../../test/renderApp'

const header = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name })
const card = (name: string) => screen.findByRole('article', { name })

describe('Browse', () => {
  beforeEach(() => signInTestUser())

  it('shows the bird count in the header and a card that links to the bird', async () => {
    renderApp('/')
    expect(await header(/^Browse · \d+ birds$/)).toBeInTheDocument()
    const robin = await card('American Robin')
    expect(within(robin).getByRole('link', { name: 'American Robin' })).toHaveAttribute(
      'href',
      '/birds/turdus_migratorius',
    )
    expect(within(robin).getByText('Turdus migratorius')).toBeInTheDocument()
    expect(within(robin).getByText('seen 3×')).toBeInTheDocument()
  })

  it('shows an allowed photo with its credit, and enlarges it without leaving the page', async () => {
    const user = userEvent.setup()
    renderApp('/?q=Photo Bird')
    const bird = await card('Photo Bird (test data)')
    expect(within(bird).getByRole('img')).toHaveAttribute('loading', 'lazy')
    expect(within(bird).getByText('Test Photographer')).toBeInTheDocument()
    await user.click(within(bird).getByRole('button', { name: /^Enlarge/ }))
    const viewer = screen.getByRole('dialog', { name: 'Enlarged picture: Photo Bird (test data)' })
    await user.click(within(viewer).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await header("1 result for 'Photo Bird'")).toBeInTheDocument()
  })

  it('shows no photo on a card whose photo license is blocked', async () => {
    renderApp('/?q=robin')
    const robin = await card('American Robin')
    expect(within(robin).queryByRole('img')).not.toBeInTheDocument() // cc-by-nc is blocked
  })

  it('filters by the search text in the address', async () => {
    renderApp('/?q=robin')
    expect(await header("1 result for 'robin'")).toBeInTheDocument()
    expect(within(screen.getByRole('main')).getAllByRole('article')).toHaveLength(1)
  })

  it('finds the birds of a state, and of a region that has the state in it', async () => {
    const user = userEvent.setup()
    renderApp('/?q=Bird')
    await user.selectOptions(await screen.findByLabelText('Where it lives'), 'Ohio')
    expect(await header("1 result for 'Bird' in Ohio")).toBeInTheDocument()
    expect(await card('Photo Bird (test data)')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Where it lives'), 'Southwest')
    expect(await header("1 result for 'Bird' in Southwest")).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Where it lives'), 'East Coast')
    expect(await screen.findByText("No birds match 'Bird'.")).toBeInTheDocument()
  })

  it('finds a bird by its second habitat', async () => {
    const user = userEvent.setup()
    renderApp('/')
    await user.selectOptions(await screen.findByLabelText('Habitat'), 'Desert')
    expect(await header('1 result')).toBeInTheDocument()
    expect(await card('Photo Bird (test data)')).toBeInTheDocument()
  })

  it('combines filters and clears them, keeping the search text', async () => {
    const user = userEvent.setup()
    renderApp('/?q=a&seen=true')
    const seen = await header(/for 'a'$/)
    await user.selectOptions(screen.getByLabelText('Main color'), 'Red')
    expect(await card('Northern Cardinal')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => expect(screen.getByLabelText('Spotted')).toHaveValue(''))
    expect(seen).toHaveTextContent(/for 'a'$/)
  })

  it('sorts, and goes back to the first page', async () => {
    const user = userEvent.setup()
    setPreferences({ pageSize: 25 })
    renderApp('/?page=2')
    expect(await screen.findByText('Page 2 of 2')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Sort by'), 'Name, Z to A')
    expect(await screen.findByText('Page 1 of 2')).toBeInTheDocument()
  })

  it('has pages, as long as the user wants them', async () => {
    const user = userEvent.setup()
    setPreferences({ pageSize: 25 })
    renderApp('/')
    await card('American Robin')
    const main = screen.getByRole('main')
    expect(within(main).getAllByRole('article')).toHaveLength(25)
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByText('Page 2 of 2')).toBeInTheDocument()
    await waitFor(() => expect(within(main).queryAllByRole('article').length).toBeGreaterThan(0))
    expect(within(main).getAllByRole('article').length).toBeLessThan(25)
    expect(screen.queryByRole('article', { name: 'American Robin' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    await user.selectOptions(screen.getByLabelText('Per page'), '50')
    await waitFor(() => expect(within(main).getAllByRole('article').length).toBeGreaterThan(25))
    expect(screen.queryByRole('navigation', { name: 'Pages' })).not.toBeInTheDocument()
  })

  it('shows no results and goes back to every bird', async () => {
    const user = userEvent.setup()
    renderApp('/?q=xyzzy')
    expect(await screen.findByText("No birds match 'xyzzy'.")).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show all birds' }))
    expect(await card('American Robin')).toBeInTheDocument()
  })

  it('a bird page belongs to Browse, and there is no tab of its own for it', async () => {
    renderApp('/birds/turdus_migratorius')
    await header('American Robin')
    expect(screen.getByRole('link', { name: 'BROWSE' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByText('FIELD NOTES')).not.toBeInTheDocument()
  })
})
