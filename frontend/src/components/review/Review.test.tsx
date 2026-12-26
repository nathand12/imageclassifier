import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { BOXES, makeDetection } from '../../mocks/seed'
import { server } from '../../mocks/server'
import { TEST_USER, userData } from '../../mocks/state'
import { renderApp, signInTestUser } from '../../test/renderApp'

const header = (name: string) => screen.findByRole('heading', { level: 1, name })
const guess = (name: string) => screen.findByRole('heading', { level: 2, name })
const button = (name: RegExp | string) => screen.getByRole('button', { name })

const birds = () => userData(TEST_USER.id).photos.find((p) => p.id === 2)!.detections
const bird = (id: number) => birds().find((d) => d.id === id)!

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
  it('goes from bird to bird with yes and no, then asks for the name of each no', async () => {
    const user = userEvent.setup()
    renderApp('/review')
    expect(await header('Review · 3 left')).toBeInTheDocument()
    await guess('Blue Jay?')
    await user.click(button(/^Yes/))
    await guess('Northern Cardinal?')
    await user.click(button(/^No /))
    await guess('American Robin?')
    await user.click(button(/^Yes/))

    expect(await header('Review · 1 to name')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Yes/ })).toBeNull()
    await user.click(button(/Blue Jay/))
    expect(await screen.findByText('All done. Every bird is reviewed.')).toBeInTheDocument()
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

  it('swipes: right is yes, left is no, a small move is nothing', async () => {
    renderApp('/review')
    await guess('Blue Jay?')
    const swipe = (to: number) => {
      const card = screen.getByRole('img', { name: /^Your photo, maybe/ }).parentElement!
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
    expect(button('Name the 1 you said no to')).toBeInTheDocument()
    await waitFor(() => expect(bird(22).review_status).toBe('CONFIRMED'))
    expect(bird(31).review_status).toBe('UNREVIEWED')
  })

  it('remembers the birds with a no until they have a name', async () => {
    const user = userEvent.setup()
    const { unmount } = renderApp('/review')
    await guess('Blue Jay?')
    await user.click(button(/^No /))
    await guess('Northern Cardinal?')
    unmount()
    renderApp('/review')
    expect(await header('Review · 2 left')).toBeInTheDocument()
    expect(button('Name the 1 you said no to')).toBeInTheDocument()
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
    expect(await header('Review · 3 left')).toBeInTheDocument()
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

  it('says when nothing waits', async () => {
    birds().splice(1)
    renderApp('/review')
    expect(await screen.findByText('Nothing to review.')).toBeInTheDocument()
  })
})
