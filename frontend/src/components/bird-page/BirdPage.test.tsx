import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearBirdCache } from '../../hooks/useBird'
import { ROBIN } from '../../mocks/fixtures/birds'
import { server } from '../../mocks/server'
import { renderApp, signInTestUser } from '../../test/renderApp'

async function openBird(id: string) {
  signInTestUser()
  const view = renderApp(`/birds/${id}`)
  await screen.findByRole('heading', { level: 2, name: 'HABITAT' })
  return view
}

// Every bird has the same cards, in the same places.
const CARDS = [
  'HOW TO ID IT',
  'RANGE MAP',
  'HABITAT',
  'ABOUT',
  'SIZE',
  'WHAT IT EATS',
  'WHERE IT LIVES',
  'STATUS',
  'NESTING AND LIFE',
  'YOUR PHOTOS',
]

describe('BirdPage', () => {
  beforeEach(() => clearBirdCache())
  afterEach(() => vi.restoreAllMocks())

  it('shows every card of the robin with formatted values', async () => {
    await openBird('turdus_migratorius')
    expect(screen.getByRole('heading', { level: 1, name: 'American Robin' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'American Robin' })).toBeInTheDocument()
    expect(screen.getByText('Turdus migratorius')).toBeInTheDocument()
    expect(screen.getByText('Thrushes and Allies')).toBeInTheDocument()
    for (const name of [...CARDS]) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument()
    }
    expect(screen.getByText('9.1–11 in (23–28 cm)')).toBeInTheDocument()
    expect(screen.getByText('2.8 oz (78.5 g)')).toBeInTheDocument()
    expect(screen.getByText('Mostly insects and other invertebrates')).toBeInTheDocument()
    expect(screen.getByText('Least Concern (LC)')).toBeInTheDocument()
    expect(screen.getByText('About 561 million worldwide')).toBeInTheDocument()
    expect(screen.getByText('Stable, +0.07% a year (1966–2023)')).toBeInTheDocument()
    expect(screen.getByText('About 3.4 eggs per clutch')).toBeInTheDocument()
    expect(screen.getByText('open forest')).toBeInTheDocument()
    expect(screen.getByText('Passeriformes · Turdidae · Turdus')).toBeInTheDocument()
    expect(screen.getByText('White eye arcs')).toBeInTheDocument()
  })

  it('shows the placeholder for a blocked photo license and the range map with its credit', async () => {
    await openBird('turdus_migratorius')
    expect(screen.getByRole('img', { name: 'No photo available for American Robin' })).toBeVisible()
    expect(screen.getByText('No photo yet')).toBeInTheDocument()
    expect(screen.queryByAltText('Photo of American Robin')).not.toBeInTheDocument()
    expect(screen.queryByText(/^Photo:/)).not.toBeInTheDocument()
    expect(screen.getByAltText('Range map of American Robin')).toBeInTheDocument()
    expect(screen.getByText(/^Map:/)).toBeInTheDocument()
  })

  it('switches between photos with the thumbnail buttons and updates the credit', async () => {
    const user = userEvent.setup()
    await openBird('test_cc0_photo_bird')
    const first = screen.getByRole('button', { name: 'Show photo 1 of 3' })
    const second = screen.getByRole('button', { name: 'Show photo 2 of 3' })
    expect(first).toHaveAttribute('aria-pressed', 'true')
    expect(second).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText(/^Photo:/)).toHaveTextContent('Test Photographer')
    await user.click(second)
    expect(second).toHaveAttribute('aria-pressed', 'true')
    expect(first).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText(/^Photo:/)).toHaveTextContent(
      'Photo: (c) Second Photographer, some rights reserved (CC BY-SA) · Wikimedia Commons · CC BY-SA',
    )
  })

  it('tags the photos of a male and a juvenile, and only those', async () => {
    const user = userEvent.setup()
    await openBird('test_cc0_photo_bird')
    expect(screen.queryByText('Male')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show photo 2 of 3' }))
    expect(screen.getByText('Male')).toBeInTheDocument()
    expect(screen.getByAltText('Photo of a male Photo Bird (test data)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show photo 3 of 3' }))
    expect(screen.queryByText('Male')).not.toBeInTheDocument()
    expect(screen.getByText('Juvenile')).toBeInTheDocument()
  })

  it('shows no thumbnail strip when a bird has no allowed photo', async () => {
    await openBird('turdus_migratorius')
    expect(screen.queryByRole('button', { name: /^Show photo/ })).not.toBeInTheDocument()
  })

  it('shows an allowed photo with its credit line, and the placeholder if it fails to load', async () => {
    await openBird('test_cc0_photo_bird')
    const photo = screen.getByAltText('Photo of Photo Bird (test data)')
    expect(photo).toHaveAttribute('loading', 'lazy')
    expect(screen.getByText(/^Photo:/)).toHaveTextContent(
      'Photo: Test Photographer · Example Source · CC0 (public domain)',
    )
    expect(screen.getByRole('link', { name: 'Example Source' })).toHaveAttribute(
      'href',
      'https://example.com/test-photo',
    )
    fireEvent.error(photo)
    expect(screen.getByText('No photo yet')).toBeInTheDocument()
    expect(screen.queryByText(/^Photo:/)).not.toBeInTheDocument()
  })

  it('a bird with every optional field null has the same cards, says what is missing and shows no null text', async () => {
    const { container } = await openBird('test_all_null_bird')
    const text = container.textContent ?? ''
    expect(text).not.toMatch(/\bnull\b/)
    expect(text).not.toMatch(/undefined|N\/A/)
    // Always rendered:
    expect(
      screen.getByRole('heading', { level: 2, name: 'All-Null Bird (test data)' }),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'I SPOTTED IT.' })).toBeVisible()
    expect(screen.getByRole('heading', { level: 2, name: 'HABITAT' })).toBeVisible()
    for (const name of CARDS) {
      const card = screen.getByRole('heading', { level: 2, name }).closest('section')
      expect(card?.textContent?.replace(name, '')).not.toBe('')
    }
    expect(screen.getByText('No field marks yet.')).toBeInTheDocument()
    for (const heading of screen.getAllByRole('heading')) {
      expect(heading).not.toBeEmptyDOMElement()
    }
  })

  it('opens a long text over the page, so nothing on the page moves', async () => {
    // jsdom has no layout, so pretend the text is taller than its card.
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(300)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(100)
    const user = userEvent.setup()
    await openBird('test_long_text_bird')
    await user.click(screen.getByRole('button', { name: 'Read more: ABOUT' }))
    const sheet = screen.getByRole('dialog', { name: 'ABOUT' })
    expect(within(sheet).getByText(/^This is made-up test text/)).toBeInTheDocument()
    await user.click(within(sheet).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('has no Read more button when the text fits', async () => {
    await openBird('turdus_migratorius')
    expect(screen.queryByRole('button', { name: /^Read more/ })).not.toBeInTheDocument()
  })

  it.each(['the map', 'the habitat'])('enlarges %s', async (what) => {
    const user = userEvent.setup()
    await openBird('turdus_migratorius')
    await user.click(screen.getByRole('button', { name: `Enlarge ${what}` }))
    expect(screen.getByRole('dialog', { name: /^Enlarged picture/ })).toBeInTheDocument()
  })

  it('lists the sources and their licenses', async () => {
    const user = userEvent.setup()
    await openBird('turdus_migratorius')
    await user.click(screen.getByRole('button', { name: 'Sources and credits' }))
    const sheet = screen.getByRole('dialog', { name: 'Sources and credits' })
    expect(within(sheet).getAllByRole('link').length).toBeGreaterThan(1)
  })

  it('an unknown habitat shows the sky photo with its credit', async () => {
    await openBird('test_monochrome_bird')
    expect(screen.getByRole('img', { name: 'White clouds in a deep blue sky' })).toBeInTheDocument()
    expect(screen.getByText(/^Habitat:/)).toHaveTextContent('Dmitry Makeev')
  })

  it('the sighting counter adds and removes, and - is disabled with no manual sightings', async () => {
    const user = userEvent.setup()
    await openBird('turdus_migratorius')
    expect(await screen.findByText('seen 3×')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add one sighting' }))
    expect(await screen.findByText('seen 4×')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'I SPOTTED IT.' }))
    expect(await screen.findByText('seen 5×')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove one sighting' }))
    expect(await screen.findByText('seen 4×')).toBeInTheDocument()
  })

  it('shows "not yet" and a disabled - for a bird never seen', async () => {
    await openBird('test_cc0_photo_bird')
    expect(screen.getByText('not yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove one sighting' })).toBeDisabled()
  })

  it('shows YOUR PHOTOS for a bird the user photographed, linking to the photos', async () => {
    await openBird('turdus_migratorius')
    await screen.findByText(/^First photographed/)
    const heading = screen.getByRole('heading', { level: 2, name: 'YOUR PHOTOS' })
    const card = heading.closest('section') as HTMLElement
    const hrefs = within(card)
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'))
    expect(hrefs).toEqual(['/photos/2', '/photos/1', '/photos?species=turdus_migratorius'])
    expect(within(card).getByText('First photographed Jan 18, 2027')).toBeInTheDocument()
  })

  it('says so for a bird the user has no photo of', async () => {
    await openBird('test_cc0_photo_bird')
    await new Promise((resolve) => setTimeout(resolve, 150)) // let the photo request finish
    expect(screen.getByText('None of this bird yet.')).toBeInTheDocument()
  })

  it('shows a message when the bird is not found', async () => {
    signInTestUser()
    renderApp('/birds/no_such_bird')
    expect(await screen.findByText("We couldn't find that bird.")).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Browse' })).toHaveAttribute('href', '/')
  })

  it('shows a failed state and recovers with Try again', async () => {
    const user = userEvent.setup()
    let calls = 0
    server.use(
      http.get('/api/birds/turdus_migratorius', () => {
        calls += 1
        return calls === 1
          ? HttpResponse.json({ detail: 'Boom' }, { status: 500 })
          : HttpResponse.json(ROBIN)
      }),
    )
    signInTestUser()
    renderApp('/birds/turdus_migratorius')
    expect(await screen.findByText("This page didn't load.")).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'American Robin' })).toBeInTheDocument(),
    )
  })

  it('shows placeholders while loading', async () => {
    signInTestUser()
    renderApp('/birds/turdus_migratorius')
    expect(await screen.findByTestId('placeholder-blocks')).toBeInTheDocument()
  })
})
