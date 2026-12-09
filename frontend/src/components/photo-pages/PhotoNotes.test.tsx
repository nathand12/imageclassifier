import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../../mocks/server'
import { renderApp, signInTestUser } from '../../test/renderApp'

const header = (name: string) => screen.findByRole('heading', { level: 1, name })

describe('PhotoNotes', () => {
  it('shows the photo, a box and a pill for each bird, and the cards for the first bird', async () => {
    signInTestUser()
    renderApp('/photos/2')
    expect(await header('Photo notes · American Robin')).toBeInTheDocument()
    expect(screen.getByAltText('Your photo: several_birds_test.jpg')).toHaveAttribute(
      'src',
      '/api/photos/2/file',
    )
    const box1 = screen.getByRole('button', { name: 'Bird 1: American Robin' })
    expect(box1).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Bird 2: Blue Jay' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.getByRole('button', { name: '3 Northern Cardinal' })).toBeInTheDocument()
    expect(screen.getByText('Confident')).toBeInTheDocument()
    expect(screen.getByText('Open American Robin in the field guide')).toBeInTheDocument()
    // The robin is confirmed on this photo.
    expect(screen.getByRole('button', { name: 'SPOTTED.' })).toBeDisabled()
    expect(await screen.findByText('seen 2×')).toBeInTheDocument()
  })

  it('choosing a box, or a pill, selects that bird and every card follows', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos/2')
    await header('Photo notes · American Robin')

    await user.click(screen.getByRole('button', { name: 'Bird 2: Blue Jay' }))
    expect(await header('Photo notes · Blue Jay')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bird 2: Blue Jay' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: '2 Blue Jay' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByText('Check this one')).toBeInTheDocument()
    expect(screen.getByText('71%')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'I SPOTTED IT.' })).toBeEnabled()
    expect(screen.getByRole('link', { name: /Open Blue Jay/ })).toHaveAttribute(
      'href',
      '/birds/cyanocitta_cristata',
    )

    // The page colors follow the bird.
    const root = document.querySelector('.bird-theme') as HTMLElement
    const jayPop = root.style.getPropertyValue('--bird-pop')
    await user.click(screen.getByRole('button', { name: '3 Northern Cardinal' }))
    expect(await header('Photo notes · Northern Cardinal')).toBeInTheDocument()
    expect(root.style.getPropertyValue('--bird-pop')).not.toBe(jayPop)
  })

  it('a box can be chosen with the keyboard', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos/2')
    await header('Photo notes · American Robin')
    screen.getByRole('button', { name: 'Bird 3: Northern Cardinal' }).focus()
    await user.keyboard('{Enter}')
    expect(await header('Photo notes · Northern Cardinal')).toBeInTheDocument()
  })

  it('confirm shows SPOTTED., updates the sightings line, and Undo takes it back', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos/1')
    await header('Photo notes · American Robin')
    expect(await screen.findByText('seen 2×')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'I SPOTTED IT.' }))
    expect(await screen.findByRole('button', { name: 'SPOTTED.' })).toBeDisabled()
    expect(screen.getByText('Spotted: American Robin.')).toBeInTheDocument() // the live region
    expect(await screen.findByText('seen 3×')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('button', { name: 'I SPOTTED IT.' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
    expect(await screen.findByText('seen 2×')).toBeInTheDocument()
  })

  it('choosing an other guess corrects the bird', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos/1')
    await header('Photo notes · American Robin')
    expect(screen.getByRole('heading', { name: 'other guesses' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Northern Cardinal/ }))
    expect(await header('Photo notes · Northern Cardinal')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'CHANGED.' })).toBeInTheDocument()
    expect(screen.getByText('Changed to Northern Cardinal.')).toBeInTheDocument()
    expect(screen.getByText('YOUR CHOICE:')).toBeInTheDocument()
  })

  it('"Pick another" searches all birds and corrects to the one chosen', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos/1')
    await header('Photo notes · American Robin')
    await user.click(screen.getByRole('button', { name: 'Pick another' }))
    await user.type(screen.getByLabelText('Search all birds'), 'mallard')
    // Mallard is also an "other guess", so look only inside the search results. The list is
    // replaced while the search runs, so look it up again on every try.
    const inResults = () =>
      within(screen.getByRole('list', { name: 'Matching birds' })).getByRole('button', {
        name: /Mallard/,
      })
    await waitFor(() => expect(inResults()).toBeInTheDocument(), { timeout: 4000 })
    await user.click(inResults())
    expect(await header('Photo notes · Mallard')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'CHANGED.' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Search all birds')).not.toBeInTheDocument()
  })

  it('"Not a bird" marks the bird and can be undone', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos/1')
    await header('Photo notes · American Robin')
    await user.click(screen.getByRole('button', { name: 'Not a bird' }))
    expect(await screen.findByRole('button', { name: 'NOT A BIRD.' })).toBeDisabled()
    expect(screen.getByText('Marked as not a bird.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('button', { name: 'I SPOTTED IT.' })).toBeEnabled()
  })

  it('shows a short message and changes nothing when saving fails', async () => {
    const user = userEvent.setup()
    signInTestUser()
    server.use(
      http.patch('/api/detections/:id', () =>
        HttpResponse.json({ detail: 'Something broke.' }, { status: 500 }),
      ),
    )
    renderApp('/photos/1')
    await header('Photo notes · American Robin')
    await user.click(screen.getByRole('button', { name: 'I SPOTTED IT.' }))
    expect(await screen.findByText('Something broke.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'I SPOTTED IT.' })).toBeEnabled()
  })

  it('a photo with no bird has no boxes and says so', async () => {
    signInTestUser()
    renderApp('/photos/3')
    expect(await header('Photo notes · No bird found')).toBeInTheDocument()
    expect(screen.getByText('No bird found')).toBeInTheDocument()
    expect(screen.getByText('No bird was found in this photo.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Bird / })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'I SPOTTED IT.' })).not.toBeInTheDocument()
    expect(screen.queryByText(/in the field guide/)).not.toBeInTheDocument()
  })

  it('a failed photo says it did not finish, and Try again identifies it', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos/4')
    expect(await header("Photo notes · Didn't finish")).toBeInTheDocument()
    expect(screen.getByText("Didn't finish")).toBeInTheDocument()
    expect(
      screen.getByText("The identifier didn't answer. Your photo is saved."),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Bird / })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await header('Photo notes · American Robin')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bird 1: American Robin' })).toBeInTheDocument()
  })

  it('shows the photo details that exist and hides the rest', async () => {
    signInTestUser()
    renderApp('/photos/1')
    await header('Photo notes · American Robin')
    const card = screen.getByText('PHOTO DETAILS').closest('section') as HTMLElement
    expect(within(card).getByText('Taken Jan 18, 2027')).toBeInTheDocument()
    expect(within(card).getByText('Camera: TEST CAMERA')).toBeInTheDocument()
    expect(within(card).getByText('Size: 4000 × 3000 px')).toBeInTheDocument()
    expect(within(card).getByText('Uploaded Jan 20, 2027')).toBeInTheDocument()
  })

  it('says when the photo is not found', async () => {
    signInTestUser()
    renderApp('/photos/999')
    expect(await screen.findByText("We couldn't find that photo.")).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to My photos' })).toHaveAttribute(
      'href',
      '/photos',
    )
  })

  it('says when the request failed and Try again loads it', async () => {
    const user = userEvent.setup()
    signInTestUser()
    server.use(
      http.get('/api/photos/:id', () => HttpResponse.json({ detail: 'x' }, { status: 500 }), {
        once: true,
      }),
    )
    renderApp('/photos/1')
    expect(await screen.findByText("This page didn't load.")).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await header('Photo notes · American Robin')).toBeInTheDocument()
  })

  it('deleting asks first, then goes to My photos', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos/3')
    await header('Photo notes · No bird found')
    await user.click(screen.getByRole('button', { name: 'Delete photo' }))
    // Keeping it closes the question and deletes nothing.
    await user.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(screen.getByRole('button', { name: 'Delete photo' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete photo' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete it' }))
    expect(await header('My photos · 3')).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: /no_bird_test/ })).not.toBeInTheDocument(),
    )
  })
})
