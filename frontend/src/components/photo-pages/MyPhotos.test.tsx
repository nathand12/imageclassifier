import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp, signInTestUser } from '../../test/renderApp'

const header = (name: string) => screen.findByRole('heading', { level: 1, name })

// The card whose link has this name.
const cardOf = (name: RegExp) =>
  screen.getByRole('link', { name }).closest('article') as HTMLElement

describe('MyPhotos', () => {
  it('shows the count in the header and one link per photo', async () => {
    signInTestUser()
    renderApp('/photos')
    expect(await header('My photos · 4')).toBeInTheDocument()
    const links = screen.getAllByRole('link', {
      name: /one_bird_test|American Robin|failed_test|no_bird/,
    })
    const hrefs = links.map((l) => l.getAttribute('href'))
    expect(hrefs).toEqual(
      expect.arrayContaining(['/photos/1', '/photos/2', '/photos/3', '/photos/4']),
    )
  })

  it('a card shows every species, the day it was taken, the place and the status word', async () => {
    signInTestUser()
    renderApp('/photos')
    await header('My photos · 4')
    const several = within(cardOf(/Blue Jay/))
    expect(several.getByText('American Robin')).toBeInTheDocument()
    expect(several.getByText('Northern Cardinal')).toBeInTheDocument()
    expect(several.getByText('Jan 19, 2027')).toBeInTheDocument()
    expect(several.getByText('Needs review')).toBeInTheDocument() // the unsure jay
    const one = within(cardOf(/^Photo notes: American Robin$/))
    expect(one.getByText('Jan 18, 2027')).toBeInTheDocument() // taken, not uploaded
    expect(one.getByText('Spotted')).toBeInTheDocument()
    const failed = cardOf(/failed_test/)
    expect(within(failed).getByText("Didn't finish")).toBeInTheDocument()
    const none = cardOf(/no_bird_test/)
    expect(within(none).getByText('No bird')).toBeInTheDocument()
  })

  it('finds photos by typing a bird, draws its box and opens that bird', async () => {
    const user = userEvent.setup()
    signInTestUser()
    const { container } = renderApp('/photos')
    await header('My photos · 4')
    expect(container.querySelector('li svg rect')).toBeNull()

    await user.type(screen.getByLabelText('Search my photos'), 'cardinal')
    expect(await header('My photos · 1')).toBeInTheDocument()
    const card = screen.getByRole('link', { name: /^Photo notes: .*Northern Cardinal/ })
    const box = cardOf(/^Photo notes: .*Northern Cardinal/).querySelector('svg rect')
    expect(box).toHaveAttribute('x', '400') // the cardinal's box, not the robin's
    expect(box).toHaveAttribute('width', '700')

    await user.click(card)
    expect(await header('Photo notes · Northern Cardinal')).toBeInTheDocument()
  })

  it('filters by one species, with the number of photos of each', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos')
    await header('My photos · 4')
    const robin = await screen.findByRole('option', { name: 'American Robin (2)' })
    await user.selectOptions(screen.getByLabelText('Bird'), robin)
    expect(await header('My photos · 2')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Bird'), 'All birds')
    expect(await header('My photos · 4')).toBeInTheDocument()
  })

  it('sorts by the day taken and by place', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos')
    await header('My photos · 4')
    const order = () =>
      screen
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'))
        .filter((href) => /^\/photos\/\d/.test(href ?? ''))
    await user.selectOptions(screen.getByLabelText('Sort by'), 'Date taken, oldest')
    await waitFor(() =>
      expect(order()).toEqual(['/photos/4', '/photos/1', '/photos/3', '/photos/2']),
    )
    await user.selectOptions(screen.getByLabelText('Sort by'), 'Place, A to Z')
    await waitFor(() => expect(order()[0]).toBe('/photos/1'))
  })

  it('says when no photo matches the words', async () => {
    signInTestUser()
    renderApp('/photos?q=penguin')
    expect(await screen.findByText('No photos match “penguin”.')).toBeInTheDocument()
    expect(screen.getByLabelText('Search my photos')).toHaveValue('penguin')
  })

  it('each filter pill narrows the list and is kept in the address', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos')
    await header('My photos · 4')
    expect(screen.getByRole('button', { name: /^All/ })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: /^No bird/ }))
    expect(await header('My photos · 1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^No bird/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('link', { name: /no_bird_test/ })).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: /^Needs review/ }))
    expect(await screen.findByRole('link', { name: /Blue Jay/ })).toBeInTheDocument() // photo 2

    await user.click(screen.getByRole('button', { name: /^Spotted/ }))
    expect(await header('My photos · 2')).toBeInTheDocument() // photos 1 and 2
  })

  it('starts on the filter named in the address', async () => {
    signInTestUser()
    renderApp('/photos?show=nobird')
    expect(await header('My photos · 1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^No bird/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('a filter with no matches says so and "Show all" brings everything back', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos?show=nobird')
    await header('My photos · 1')
    // Delete the only no-bird photo through the page, so the filter is empty.
    await user.click(screen.getByRole('link', { name: /no_bird_test/ }))
    await user.click(await screen.findByRole('button', { name: 'Delete photo' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete it' }))
    await header('My photos · 3')
    await user.click(screen.getByRole('button', { name: /^No bird/ }))
    expect(await screen.findByText('Nothing here.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show all' }))
    expect(await header('My photos · 3')).toBeInTheDocument()
  })

  it('with no photos at all, invites the first upload', async () => {
    signInTestUser()
    const { state } = await import('../../mocks/state')
    state.data.get(1)!.photos = []
    renderApp('/photos')
    expect(await screen.findByText('No photos yet.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Identify your first bird.' })).toHaveAttribute(
      'href',
      '/identify',
    )
  })

  it('counts the photos behind each filter and the birds that wait for a review', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos')
    await header('My photos · 4')
    expect(await screen.findByRole('button', { name: /^Needs review ?1$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^No bird ?1$/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'REVIEW 1 BIRD.' }))
    expect(await header('Review · 1 left')).toBeInTheDocument()
  })

  it('has pages, and another search starts at the first one', async () => {
    signInTestUser()
    const { state } = await import('../../mocks/state')
    const data = state.data.get(1)!
    const template = data.photos[2]
    for (let i = 0; i < 60; i++) {
      data.photos.push({ ...template, id: 500 + i, original_name: `extra${i}.jpg` })
    }
    const user = userEvent.setup()
    renderApp('/photos')
    expect(await header('My photos · 64')).toBeInTheDocument()
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByText('Page 2 of 2')).toBeInTheDocument()
    await waitFor(() => expect(document.querySelectorAll('article')).toHaveLength(16))
    await user.click(screen.getByRole('button', { name: /^Needs review/ }))
    expect(await header('My photos · 1')).toBeInTheDocument()
  })
})
