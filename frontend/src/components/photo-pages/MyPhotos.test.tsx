import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { BOXES, makeDetection } from '../../mocks/seed'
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
      expect.arrayContaining(['/photos/1', '/review?photo=2', '/photos/3', '/photos/4']),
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
        .filter((href) => /^\/(photos\/|review\?photo=)\d/.test(href ?? ''))
    await user.selectOptions(screen.getByLabelText('Sort by'), 'Date taken, oldest')
    await waitFor(() =>
      expect(order()).toEqual(['/photos/4', '/photos/1', '/photos/3', '/review?photo=2']),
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
    // Back to the same filter, which has nothing left.
    expect(await screen.findByText('Nothing here.', {}, { timeout: 4000 })).toBeInTheDocument()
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
    expect(await header('Review · 1')).toBeInTheDocument()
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
    await waitFor(() => expect(document.querySelectorAll('article')).toHaveLength(14))
    await user.click(screen.getByRole('button', { name: /^Needs review/ }))
    expect(await header('My photos · 1')).toBeInTheDocument()
  })

  const viewer = () => within(screen.getByRole('dialog'))
  const fileOnScreen = () => viewer().getByRole('img').getAttribute('alt')
  const counts = async () => (await import('../../mocks/handlers/sightings')).sightingRows(1)

  it('the enlarged photo leads to the next ones in the order of the list', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos?sort=oldest') // photos 4, 1, 3, 2
    await header('My photos · 4')
    await user.click(screen.getByRole('button', { name: /^Enlarge failed_test/ }))
    expect(viewer().getByText('1 of 4')).toBeInTheDocument()
    expect(viewer().getByRole('button', { name: 'Previous photo' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    await user.click(viewer().getByRole('button', { name: 'Next photo' }))
    expect(fileOnScreen()).toMatch(/one_bird_test/)
    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}') // the last does nothing
    expect(fileOnScreen()).toMatch(/several_birds_test/)
    expect(viewer().getByText('4 of 4')).toBeInTheDocument()
    const boxes = () => screen.getByRole('dialog').querySelectorAll('[data-bird]').length
    expect(boxes()).toBeGreaterThan(1)
    await user.click(viewer().getByRole('button', { name: 'Hide boxes' }))
    expect(boxes()).toBe(0)
    await user.click(viewer().getByRole('button', { name: 'Show boxes' }))
    await user.keyboard('{ArrowLeft}')
    expect(fileOnScreen()).toMatch(/no_bird_test/)
    expect(viewer().queryByRole('button', { name: 'Hide boxes' })).toBeNull() // nothing to hide
    await user.click(viewer().getByRole('button', { name: 'Close' }))
    expect(screen.getByRole('link', { name: /no_bird_test/ })).toHaveFocus()
  })

  it('goes on to the next page of the list and back', async () => {
    const user = userEvent.setup()
    signInTestUser()
    const { state } = await import('../../mocks/state')
    const data = state.data.get(1)!
    for (let i = 0; i < 60; i++) {
      data.photos.push({
        ...data.photos[2],
        id: 500 + i,
        original_name: `extra${i}.jpg`,
        uploaded_at: '2020-01-01T00:00:00Z',
      })
    }
    renderApp('/photos')
    await header('My photos · 64')
    await user.click(screen.getByRole('button', { name: 'Enlarge extra45.jpg' })) // the 50th
    expect(viewer().getByText('50 of 64')).toBeInTheDocument()
    await user.click(viewer().getByRole('button', { name: 'Next photo' }))
    expect(await viewer().findByText('51 of 64')).toBeInTheDocument()
    expect(fileOnScreen()).toMatch(/extra46/)
    await user.keyboard('{ArrowLeft}')
    expect(await viewer().findByText('50 of 64')).toBeInTheDocument()
    expect(fileOnScreen()).toMatch(/extra45/)
  })

  it('deletes in the whole window and shows the next photo', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos?sort=oldest')
    await header('My photos · 4')
    await user.click(screen.getByRole('button', { name: /^Enlarge one_bird_test/ }))
    await user.click(viewer().getByRole('button', { name: 'Delete' }))
    await user.click(viewer().getByRole('button', { name: 'Yes, delete it' }))
    expect(await viewer().findByText('2 of 3')).toBeInTheDocument()
    expect(fileOnScreen()).toMatch(/no_bird_test/)
    await user.keyboard('{ArrowRight}') // the pressed button is gone; the keys still work
    expect(fileOnScreen()).toMatch(/several_birds_test/)
  })

  it('selects a row of photos and deletes them', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos?sort=oldest')
    await header('My photos · 4')
    await user.click(screen.getByRole('button', { name: 'Select photos' }))
    await user.click(screen.getByRole('checkbox', { name: /failed_test/ }))
    await user.keyboard('{Shift>}')
    await user.click(screen.getByRole('checkbox', { name: /no_bird_test/ }))
    await user.keyboard('{/Shift}')
    const bar = within(screen.getByRole('region', { name: 'Selected photos' }))
    expect(bar.getByText('3 photos selected')).toBeInTheDocument()
    await user.click(bar.getByRole('button', { name: 'Delete' }))
    await user.click(bar.getByRole('button', { name: 'Yes, delete' }))
    expect(await header('My photos · 1')).toBeInTheDocument()
    await user.click(bar.getByRole('button', { name: 'Done' }))
    expect(screen.getByRole('link', { name: /Blue Jay/ })).toBeInTheDocument()
  })

  it('photos in a group count once, and can be taken apart', async () => {
    const user = userEvent.setup()
    signInTestUser()
    const robins = async () => (await counts()).find((r) => r.species_id === 'turdus_migratorius')
    renderApp('/photos')
    await header('My photos · 4')
    const before = (await robins())!.count
    await user.click(screen.getByRole('button', { name: 'Select photos' }))
    await user.click(screen.getByRole('checkbox', { name: /one_bird_test/ }))
    expect(screen.getByRole('button', { name: 'Group' })).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /several_birds_test/ }))
    await user.click(screen.getByRole('button', { name: 'Group' }))
    expect(await screen.findAllByText('2 photos together')).toHaveLength(1)
    expect(await header('My photos · 3')).toBeInTheDocument() // the group is one card
    expect((await robins())!.count).toBe(before - 1)

    await user.click(screen.getByRole('checkbox', { name: /several_birds_test/ }))
    expect(screen.getByText('2 photos selected')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ungroup' }))
    await waitFor(() => expect(screen.queryByText(/photos together$/)).not.toBeInTheDocument())
    expect((await robins())!.count).toBe(before)
  })

  it('a group is one card: it opens all of its photos, and is deleted as a whole', async () => {
    const user = userEvent.setup()
    signInTestUser()
    const { state } = await import('../../mocks/state')
    const data = state.data.get(1)!
    const robin = data.photos.find((photo) => photo.id === 1)!
    for (const id of [11, 12]) {
      data.photos.push({ ...robin, id, original_name: `burst${id}.jpg`, detections: [] })
    }
    const jay = makeDetection(110, 11, 'cyanocitta_cristata', 0.9, BOXES[0], false)
    data.photos.find((photo) => photo.id === 11)!.detections = [jay]
    for (const id of [1, 11, 12]) data.groups.set(id, 5)
    renderApp('/photos')
    expect(await header('My photos · 4')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /^All ?4$/ })).toBeInTheDocument()
    const card = screen.getByRole('link', { name: 'All 3 photos: American Robin, Blue Jay' })
    expect(card).toHaveAttribute('href', '/photos/groups?group=5')
    await user.click(card)
    expect(await screen.findAllByTitle('Photo notes')).toHaveLength(3)
    expect(screen.getAllByTitle('Photo notes')[0]).toHaveAttribute('href', '/photos/1')

    await user.click(screen.getByRole('link', { name: 'MY PHOTOS' }))
    await user.click(await screen.findByRole('button', { name: 'Select photos' }))
    await user.click(screen.getByRole('checkbox', { name: /American Robin, Blue Jay, one_bird/ }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText(/^Delete 3 photos\?/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(await header('My photos · 3')).toBeInTheDocument()
    expect(data.photos.some((photo) => [1, 11, 12].includes(photo.id))).toBe(false)
  })

  it('selects by upload time, on all pages, and deletes only photos of that time', async () => {
    const user = userEvent.setup()
    signInTestUser()
    const { state } = await import('../../mocks/state')
    const data = state.data.get(1)!
    const robin = data.photos.find((photo) => photo.id === 1)!
    const add = (id: number, uploaded_at: string) =>
      data.photos.push({ ...robin, id, original_name: `x${id}.jpg`, uploaded_at, detections: [] })
    for (let i = 0; i < 60; i++) {
      add(500 + i, `2020-01-02T12:${String(i).padStart(2, '0')}:00Z`)
    }
    add(600, '2020-01-03T12:00:00Z')
    for (const id of [500, 501, 600]) data.groups.set(id, 5) // uploaded on two days
    const kept = data.photos.length - 60
    renderApp('/photos')
    const uploaded = await screen.findByLabelText('Uploaded')
    const day = await within(uploaded).findByRole('option', { name: 'Jan 2, 2020 (60 photos)' })
    await user.selectOptions(uploaded, day)
    expect(await header('My photos · 59')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Select photos' }))
    await user.click(screen.getByRole('button', { name: 'Select all 59' }))
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    expect(await screen.findByText(/^Delete 60 photos\?/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(await screen.findByText('Nothing here.', {}, { timeout: 4000 })).toBeInTheDocument()
    expect(data.photos).toHaveLength(kept)
    expect(data.photos.some((photo) => photo.id === 600)).toBe(true)
  })

  it('finds the photos uploaded between two dates', async () => {
    const user = userEvent.setup()
    signInTestUser()
    const { state } = await import('../../mocks/state')
    state.data.get(1)!.photos[0].uploaded_at = '2020-01-02T12:00:00Z'
    renderApp('/photos')
    await user.selectOptions(await screen.findByLabelText('Uploaded'), 'Choose dates…')
    fireEvent.change(await screen.findByLabelText('From'), { target: { value: '2020-01-01' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2020-01-05' } })
    expect(await header('My photos · 1')).toBeInTheDocument()
  })
})
