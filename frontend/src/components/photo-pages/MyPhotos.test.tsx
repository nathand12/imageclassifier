import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp, signInTestUser } from '../../test/renderApp'

const header = (name: string) => screen.findByRole('heading', { level: 1, name })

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

  it('a card shows the bird, the date, the status word and "+2 more"', async () => {
    signInTestUser()
    renderApp('/photos')
    await header('My photos · 4')
    const several = screen.getByRole('link', { name: /\+2 more/ })
    expect(several).toHaveAttribute('href', '/photos/2')
    expect(within(several).getByText('American Robin')).toBeInTheDocument()
    expect(within(several).getByText('Jan 19, 2027')).toBeInTheDocument()
    expect(within(several).getByText('Spotted')).toBeInTheDocument()
    const failed = screen.getByRole('link', { name: /failed_test/ })
    expect(within(failed).getByText("Didn't finish")).toBeInTheDocument()
    const none = screen.getByRole('link', { name: /no_bird_test/ })
    expect(within(none).getByText('No bird')).toBeInTheDocument()
    expect(
      within(screen.getByRole('link', { name: /one_bird|American Robin.*Needs review/ })).getByText(
        /Needs review|Spotted/,
      ),
    ).toBeInTheDocument()
  })

  it('each filter pill narrows the list and is kept in the address', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos')
    await header('My photos · 4')
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'No bird' }))
    expect(await header('My photos · 1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'No bird' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('link', { name: /no_bird_test/ })).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Needs review' }))
    expect(await header('My photos · 2')).toBeInTheDocument() // photos 1 and 2

    await user.click(screen.getByRole('button', { name: 'Spotted' }))
    expect(await header('My photos · 1')).toBeInTheDocument() // photo 2
  })

  it('starts on the filter named in the address', async () => {
    signInTestUser()
    renderApp('/photos?show=nobird')
    expect(await header('My photos · 1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'No bird' })).toHaveAttribute('aria-pressed', 'true')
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
    await user.click(screen.getByRole('button', { name: 'No bird' }))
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

  it('shows Load more while pages remain', async () => {
    signInTestUser()
    const { state } = await import('../../mocks/state')
    const data = state.data.get(1)!
    const template = data.photos[2]
    for (let i = 0; i < 30; i++) {
      data.photos.push({ ...template, id: 500 + i, original_name: `extra${i}.jpg` })
    }
    const user = userEvent.setup()
    renderApp('/photos')
    expect(await header('My photos · 34')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Load more' }))
    await screen.findByRole('link', { name: /extra0\.jpg/ })
    await screen.findByRole('link', { name: /extra29\.jpg/ })
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument()
  })
})
