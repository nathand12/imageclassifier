import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { BOXES, makeDetection } from '../../mocks/seed'
import { server } from '../../mocks/server'
import { TEST_USER, userData } from '../../mocks/state'
import { renderApp, signInTestUser } from '../../test/renderApp'

const header = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name })
const guess = (name: string) => screen.findByRole('heading', { level: 2, name })
const button = (name: RegExp | string) => screen.getByRole('button', { name })

const birds = () => userData(TEST_USER.id).photos.find((p) => p.id === 2)!.detections
const bird = (id: number) => birds().find((d) => d.id === id)!
const waiting = () =>
  [22, 31, 32].map(bird).filter((d) => d.review_status === 'UNREVIEWED' && !d.wrong_species)

// Three unsure birds: a jay (22), a cardinal (31) and a robin (32).
beforeEach(() => {
  localStorage.clear()
  signInTestUser()
  birds().push(
    makeDetection(31, 2, 'cardinalis_cardinalis', 0.6, BOXES[0], true),
    makeDetection(32, 2, 'turdus_migratorius', 0.5, BOXES[1], true),
  )
})

describe('Review', () => {
  it('goes from bird to bird; a no waits in its own tab for a name', async () => {
    const user = userEvent.setup()
    renderApp('/review')
    expect(await header('Review · 3')).toBeInTheDocument()
    await guess('Blue Jay?')
    await user.click(button(/^Yes/))
    await guess('Northern Cardinal?')
    await user.click(button(/^No ←/))
    await guess('American Robin?')
    await user.click(button(/^Yes/))
    expect(await screen.findByText('All done. Nothing left to review.')).toBeInTheDocument()
    expect(await screen.findByText(/^1 bird under "No" and "Not sure" still needs/)).toBeVisible()
    expect(bird(31).wrong_species).toBe('cardinalis_cardinalis')

    await user.click(await screen.findByRole('button', { name: 'No 1' }))
    expect(await header('No · 1')).toBeInTheDocument()
    await guess('Northern Cardinal?')
    expect(screen.queryByRole('button', { name: /^No ←/ })).toBeNull() // said already
    await user.keyboard('{ArrowLeft}')
    await guess('Northern Cardinal?')
    await user.click(button(/^Blue Jay\W*\d+%/))
    expect(await screen.findByText('No birds under "No".')).toBeInTheDocument()
    await waitFor(() => expect(bird(31).confirmed_species).toBe('cyanocitta_cristata'))
    expect(bird(22).review_status).toBe('CONFIRMED')
    expect(bird(32).review_status).toBe('CONFIRMED')
  })

  it('works with the keys alone: yes, a numbered guess, not a bird, undo', async () => {
    const user = userEvent.setup()
    renderApp('/review')
    await guess('Blue Jay?')
    await user.keyboard('{ArrowRight}')
    await guess('Northern Cardinal?')
    await user.keyboard('2') // the second guess
    await guess('American Robin?')
    await user.keyboard('n')
    await screen.findByText(/^All done/)
    await waitFor(() => expect(bird(32).review_status).toBe('REJECTED'))
    expect(bird(31).confirmed_species).toBe('cyanocitta_cristata')

    await user.keyboard('z')
    await guess('American Robin?')
    await waitFor(() => expect(bird(32).review_status).toBe('UNREVIEWED'))
  })

  it('the up key goes back one bird at a time and takes each answer back', async () => {
    const user = userEvent.setup()
    renderApp('/review')
    await guess('Blue Jay?')
    expect(button(/^Undo/)).toBeDisabled()
    expect(fireEvent.keyDown(document.body, { key: 'ArrowUp' })).toBe(true) // nothing to undo: scrolls
    await user.keyboard('{ArrowRight}')
    await guess('Northern Cardinal?')
    await user.keyboard('{ArrowLeft}')
    await guess('American Robin?')
    await user.keyboard('{ArrowUp}')
    await guess('Northern Cardinal?')
    expect(fireEvent.keyDown(document.body, { key: 'ArrowUp', repeat: true })).toBe(false) // held down
    await guess('Northern Cardinal?')
    await user.keyboard('{ArrowUp}')
    await guess('Blue Jay?')
    expect(button(/^Undo/)).toBeDisabled()
    await waitFor(() => expect(waiting()).toHaveLength(3))
  })

  it('undo goes all the way back, also after a look at another tab and page', async () => {
    const user = userEvent.setup()
    renderApp('/review')
    await guess('Blue Jay?')
    await user.click(button(/^Yes/))
    await guess('Northern Cardinal?')
    await user.keyboard('b')
    await guess('American Robin?')
    await user.click(await screen.findByRole('button', { name: 'Discarded 1' }))
    await header('Discarded · 1')
    expect(button(/^Undo/)).toBeDisabled() // nothing was answered in this tab
    await user.click(screen.getByRole('link', { name: 'SETTINGS' }))
    await header('Settings')
    await user.click(screen.getByRole('link', { name: /^REVIEW/ }))
    await guess('American Robin?')
    await user.click(button(/^Undo/))
    await guess('Northern Cardinal?')
    await user.click(button(/^Undo/))
    await guess('Blue Jay?')
    expect(button(/^Undo/)).toBeDisabled()
    expect(await header('Review · 3')).toBeInTheDocument()
    await waitFor(() => expect(waiting()).toHaveLength(3))
  })

  it('undo still reaches the birds answered before the next part of the list loaded', async () => {
    const user = userEvent.setup()
    // The server gives one bird at a time.
    server.use(
      http.get('/api/detections/waiting', () => {
        const left = waiting()
        const items = left.slice(0, 1).map((detection) => ({
          detection: { ...detection, needs_review: true },
          crop: detection.box,
          original_name: 'jay.jpg',
          width: 100,
          height: 100,
          uploaded_at: '2027-01-01T10:00:00Z',
        }))
        return HttpResponse.json({ items, total: left.length, next_cursor: null })
      }),
    )
    renderApp('/review')
    await guess('Blue Jay?')
    await user.keyboard('{ArrowRight}')
    await guess('Northern Cardinal?')
    await user.keyboard('{ArrowRight}')
    await guess('American Robin?')
    await user.keyboard('{ArrowUp}')
    await guess('Northern Cardinal?')
    await user.keyboard('{ArrowUp}')
    await guess('Blue Jay?')
    await waitFor(() => expect(waiting()).toHaveLength(3))
    await user.keyboard('{ArrowRight}')
    await guess('Northern Cardinal?')
    await user.keyboard('{ArrowRight}')
    await guess('American Robin?')
    await user.keyboard('{ArrowRight}')
    await screen.findByText(/^All done/)
  })

  it('the down key says not sure, but not while the user searches or looks at the photo', async () => {
    const user = userEvent.setup()
    renderApp('/review')
    await guess('Blue Jay?')
    expect(button('Not sure ↓')).toBeInTheDocument()
    expect(fireEvent.keyDown(document.body, { key: 'ArrowDown' })).toBe(false) // no scrolling
    await guess('Northern Cardinal?')
    expect(fireEvent.keyDown(document.body, { key: 'ArrowDown', repeat: true })).toBe(false)
    await guess('Northern Cardinal?')

    await user.click(button('Another bird'))
    await user.keyboard('{ArrowDown}') // with the focus on the button
    await user.click(screen.getByLabelText('Search all birds'))
    await user.keyboard('{ArrowDown}')
    await guess('Northern Cardinal?')
    await user.click(button('Another bird'))

    await user.click(button('Enlarge your photo'))
    const viewer = screen.getByRole('dialog')
    const boxes = () => viewer.querySelectorAll('[data-bird]').length
    expect(boxes()).toBe(1) // the bird that is asked about
    await user.click(within(viewer).getByRole('button', { name: 'Hide boxes' }))
    expect(boxes()).toBe(0)
    await user.click(within(viewer).getByRole('button', { name: 'Show boxes' }))
    await user.keyboard('{ArrowDown}')
    await user.click(within(viewer).getByRole('button', { name: 'Close' }))
    await guess('Northern Cardinal?')
    screen.getByLabelText('Identified').focus()
    await user.keyboard('{ArrowDown}')
    await guess('Northern Cardinal?')
    screen.getByLabelText('Identified').blur()

    await user.keyboard('{ArrowDown}')
    await guess('American Robin?')
    await user.keyboard('z')
    await guess('Northern Cardinal?')
    expect(birds().every((d) => d.review_status !== 'REJECTED')).toBe(true)
  })

  it('a bird that is too blurry leaves the review for good, until undo', async () => {
    const user = userEvent.setup()
    const { unmount } = renderApp('/review')
    await guess('Blue Jay?')
    await user.keyboard('b')
    await guess('Northern Cardinal?')
    expect(bird(31).review_status).toBe('UNREVIEWED') // only the one that was marked
    await user.click(button('Too blurry B'))
    await guess('American Robin?')
    await waitFor(() => expect(bird(31).review_status).toBe('TOO_BLURRY'))
    expect(bird(22).review_status).toBe('TOO_BLURRY')
    unmount()
    renderApp('/review')
    expect(await header('Review · 1')).toBeInTheDocument()
    await guess('American Robin?')
    await user.keyboard('b')
    await waitFor(() => expect(bird(32).review_status).toBe('TOO_BLURRY'))
    await user.keyboard('z')
    await guess('American Robin?')
    await waitFor(() => expect(bird(32).review_status).toBe('UNREVIEWED'))
  })

  it('shows every photo the guide has of the guess, with a label only where the data has one', async () => {
    const user = userEvent.setup()
    birds()[birds().length - 1] = makeDetection(32, 2, 'test_cc0_photo_bird', 0.5, BOXES[1], true)
    renderApp('/review')
    await guess('Blue Jay?')
    await user.keyboard('{ArrowDown}{ArrowDown}')
    await guess('Photo Bird (test data)?')
    const list = await screen.findByRole('list', { name: 'Photos of Photo Bird (test data)' })
    await waitFor(() => expect(within(list).getAllByRole('button').length).toBe(3))
    const photos = within(list).getAllByRole('button')
    expect(within(photos[0]).queryByText(/male/i)).toBeNull()
    expect(within(photos[1]).getByText('Male')).toBeInTheDocument()
    expect(within(photos[2]).getByText('Juvenile')).toBeInTheDocument()
    expect(photos[2]).toHaveAccessibleName(/Photo of a juvenile Photo Bird/)

    await user.click(photos[1])
    const viewer = within(
      screen.getByRole('dialog', { name: 'Enlarged picture: Photo Bird (test data)' }),
    )
    expect(viewer.getByText('Photo Bird (test data) · Male')).toBeInTheDocument()
    expect(viewer.getByText(/Second Photographer/)).toBeInTheDocument()
    await user.keyboard('{ArrowRight}b') // looks at the next one; answers nothing
    await user.click(viewer.getByRole('button', { name: 'Close' }))
    await guess('Photo Bird (test data)?')
    expect(birds().every((d) => d.review_status !== 'TOO_BLURRY')).toBe(true)
  })

  it('swipes: right is yes, left is no, a small move is nothing', async () => {
    renderApp('/review')
    await guess('Blue Jay?')
    const swipe = (to: number) => {
      const card = screen.getByRole('img', { name: /^Your photo, maybe/ })
      fireEvent.pointerDown(card, { button: 0, clientX: 300, clientY: 100 })
      fireEvent.pointerMove(card, { clientX: 300 + to / 2, clientY: 100 })
      fireEvent.pointerMove(card, { clientX: 300 + to, clientY: 100 })
      fireEvent.pointerUp(card, { clientX: 300 + to, clientY: 100 })
    }
    swipe(40)
    await guess('Blue Jay?')
    swipe(200)
    await guess('Northern Cardinal?')
    swipe(-200)
    await guess('American Robin?')
    await waitFor(() => expect(bird(31).wrong_species).toBe('cardinalis_cardinalis'))
    await waitFor(() => expect(bird(22).review_status).toBe('CONFIRMED'))
    expect(bird(31).review_status).toBe('UNREVIEWED')
  })

  it('brings a bird back when its answer did not save', async () => {
    const user = userEvent.setup()
    renderApp('/review')
    await guess('Blue Jay?')
    server.use(
      http.patch('/api/detections/:id', () => HttpResponse.json({}, { status: 500 }), {
        once: true,
      }),
    )
    await user.click(button(/^Yes/))
    expect(await screen.findByText(/^That didn't save/)).toBeInTheDocument()
    await guess('Blue Jay?')
    expect(await header('Review · 3')).toBeInTheDocument()
  })

  it('finds any other bird by name', async () => {
    const user = userEvent.setup()
    renderApp('/review')
    await guess('Blue Jay?')
    await user.click(button('Another bird'))
    await user.type(screen.getByLabelText('Search all birds'), 'mallard')
    await user.click(await screen.findByRole('button', { name: /^\W*Mallard$/ }))
    await guess('Northern Cardinal?')
    await waitFor(() => expect(bird(22).confirmed_species).toBe('anas_platyrhynchos'))
  })

  it('opens from a click on a picture that waits, at that bird, and goes on with the next', async () => {
    const user = userEvent.setup()
    userData(TEST_USER.id)
      .photos.find((p) => p.id === 1)!
      .detections.push(makeDetection(41, 1, 'anas_platyrhynchos', 0.6, BOXES[0], true))
    renderApp('/photos')
    await user.click(await screen.findByRole('link', { name: /^Review: .*Mallard/ }))
    await guess('Mallard?') // not the first one in the list
    await user.click(button(/^Yes/))
    await guess('Blue Jay?')
    await user.click(button(/^Yes/))
    await guess('Northern Cardinal?')
  })

  it('a photo that is answered already opens its own page', async () => {
    renderApp('/review?photo=1')
    expect(await header(/^Photo notes · /)).toBeInTheDocument()
  })

  it('a click on a picture only shows that bird: the row keeps its order', async () => {
    const user = userEvent.setup()
    renderApp('/review')
    await guess('Blue Jay?')
    const row = () =>
      within(screen.getByRole('navigation', { name: 'Birds in this tab' }))
        .getAllByRole('button', { name: /, / })
        .map((each) => each.getAttribute('aria-label')!.split(',')[0])
    const order = ['Blue Jay', 'Northern Cardinal', 'American Robin']
    expect(row()).toEqual(order)
    await user.click(button(/^American Robin, /))
    await guess('American Robin?')
    expect(row()).toEqual(order)
    expect(button('Next bird')).toBeDisabled()
    await user.click(button('Previous bird'))
    await guess('Northern Cardinal?')
    expect(row()).toEqual(order)
    expect(button(/^Northern Cardinal, /)).toHaveAttribute('aria-current', 'true')
    expect([22, 31, 32].map((id) => bird(id).review_status)).toEqual(Array(3).fill('UNREVIEWED'))

    await user.click(button(/^Yes/))
    await guess('American Robin?') // the one after it
    expect(row()).toEqual(['Blue Jay', 'American Robin'])
    await user.click(button(/^Undo/))
    await guess('Northern Cardinal?')
    expect(row()).toEqual(order) // back in its place
    await user.click(button(/^American Robin, /))
    await user.click(button(/^Yes/))
    await guess('Blue Jay?') // after the last one the first
  })

  it('the tab counts the birds that wait, down with every answer', async () => {
    const user = userEvent.setup()
    renderApp('/review')
    expect(await screen.findByRole('link', { name: 'REVIEW, 3 to review' })).toBeInTheDocument()
    await guess('Blue Jay?')
    await user.click(button(/^Yes/))
    expect(await screen.findByRole('link', { name: 'REVIEW, 2 to review' })).toBeInTheDocument()
  })

  it('every tab asks in the same way, without the answer its birds have', async () => {
    const user = userEvent.setup()
    Object.assign(bird(31), { not_sure: true })
    Object.assign(bird(32), { review_status: 'TOO_BLURRY' }) // discarded too
    renderApp('/review')
    const labels = () =>
      ['No ←', 'Yes →', 'Not a bird N', 'Too blurry B', 'Not sure ↓', /^Discard, /].map(
        (name) => screen.queryByRole('button', { name }) !== null,
      )
    await guess('Blue Jay?')
    expect(labels()).toEqual([true, true, true, true, true, false])
    await user.keyboard('d') // not offered here
    await guess('Blue Jay?')
    await user.keyboard('{ArrowRight}')

    await user.click(await screen.findByRole('button', { name: 'Reviewed 2' }))
    await user.click(await screen.findByRole('button', { name: /^Blue Jay, / }))
    await guess('Blue Jay')
    expect(labels()).toEqual([true, false, true, true, true, true])
    await user.keyboard('{ArrowRight}')
    await guess('Blue Jay')
    await user.click(button('No ←'))
    await waitFor(() => expect(bird(22).wrong_species).toBe('cyanocitta_cristata'))
    expect(bird(22).confirmed_species).toBeNull()
    await user.click(button(/^Undo/))
    await waitFor(() => expect(bird(22).review_status).toBe('CONFIRMED'))

    await user.click(await screen.findByRole('button', { name: 'Not sure 1' }))
    await guess('Northern Cardinal?')
    expect(labels()).toEqual([true, true, true, true, false, true])
    await user.click(button(/^Discard, /))
    await waitFor(() => expect(bird(31).review_status).toBe('UNRELIABLE'))
    await user.keyboard('z')
    await waitFor(() => expect(bird(31).not_sure).toBe(true))
    expect(bird(31).review_status).toBe('UNREVIEWED')
    await user.keyboard('d')

    await user.click(await screen.findByRole('button', { name: 'Discarded 2' }))
    await guess('Northern Cardinal?')
    expect(labels()).toEqual([true, true, false, false, true, false])
    expect(screen.getByText('You said: impossible to tell')).toBeInTheDocument()
    await user.click(button('Next bird'))
    await guess('American Robin?')
    expect(screen.getByText('You said: too blurry')).toBeInTheDocument()
    await user.click(button('Yes →')) // another look: it is a robin after all
    await waitFor(() => expect(bird(32).confirmed_species).toBe('turdus_migratorius'))
    await user.keyboard('{ArrowUp}')
    await waitFor(() => expect(bird(32).review_status).toBe('TOO_BLURRY')) // not just "discarded"
  })

  it('the birds the app named have a tab too', async () => {
    const user = userEvent.setup()
    renderApp('/review')
    await user.click(await screen.findByRole('button', { name: /^Named by the app \d+/ }))
    expect(await header(/^Named by the app · \d+/)).toBeInTheDocument()
    expect(button('No ←')).toBeInTheDocument()
    expect(button('Yes →')).toBeInTheDocument()
  })

  it('shows only the birds of the day that is chosen', async () => {
    const user = userEvent.setup()
    const today = userData(TEST_USER.id).photos.find((p) => p.id === 1)!
    today.uploaded_at = new Date().toISOString()
    today.detections.push(makeDetection(41, 1, 'anas_platyrhynchos', 0.6, BOXES[0], true))
    renderApp('/review')
    expect(await header('Review · 4')).toBeInTheDocument()
    await screen.findByRole('option', { name: 'Jan 19, 2027 (3 birds)' })
    await user.selectOptions(screen.getByLabelText('Identified'), 'Today (1 bird)')
    expect(await header('Review · 1')).toBeInTheDocument()
    await guess('Mallard?')
    expect(screen.getByText('Identified today')).toBeInTheDocument()
    await user.click(button(/^Yes/))
    expect(await screen.findByText('Nothing left to review for today.')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Identified'), 'Any day')
    expect(await header('Review · 3')).toBeInTheDocument()
  })

  it('a label puts the bird aside on all photos of its group, and the review ends', async () => {
    const user = userEvent.setup()
    const { photos, groups } = userData(TEST_USER.id)
    const jay = makeDetection(120, 12, 'cyanocitta_cristata', 0.6, BOXES[0], true)
    photos.push({ ...photos.find((p) => p.id === 2)!, id: 12, detections: [jay] })
    for (const id of [2, 12]) groups.set(id, 5)
    renderApp('/review')
    expect(await header('Review · 3')).toBeInTheDocument()
    await guess('Blue Jay?')
    expect(screen.getByText('2 photos of this bird, one answer')).toBeInTheDocument()
    await user.keyboard('n')
    await guess('Northern Cardinal?') // another bird on the same photo is still asked about
    await waitFor(() => expect(jay.review_status).toBe('REJECTED'))
    expect(bird(31).review_status).toBe('UNREVIEWED')
    await user.keyboard('z')
    await guess('Blue Jay?')
    await waitFor(() => expect(jay.review_status).toBe('UNREVIEWED'))
    await user.keyboard('{ArrowDown}')
    await guess('Northern Cardinal?')
    await user.keyboard('b')
    await guess('American Robin?')
    await user.keyboard('n')
    expect(await screen.findByText('All done. Nothing left to review.')).toBeInTheDocument()
    expect(await screen.findByText(/^1 bird under "No" and "Not sure" still needs/)).toBeVisible()
    expect([bird(22).not_sure, jay.not_sure]).toEqual([true, true])
    expect(await screen.findByRole('button', { name: 'To review 0' })).toBeInTheDocument()
    expect(button('Not sure 1')).toBeInTheDocument()
    expect(button('Discarded 2')).toBeInTheDocument()
    // Still to do, so the tab of the page says so.
    expect(screen.getByRole('link', { name: 'REVIEW, 1 to review' })).toBeInTheDocument()
  })

  it('says when nothing waits', async () => {
    birds().splice(1)
    renderApp('/review')
    expect(await screen.findByText('Nothing to review.')).toBeInTheDocument()
  })
})
