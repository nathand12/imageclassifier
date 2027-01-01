import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../../mocks/server'
import { TEST_USER, userData } from '../../mocks/state'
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
    expect(await screen.findByText('seen 3×')).toBeInTheDocument()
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

  it('the photo opens in the whole window, where birds can be stepped through', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos/2')
    await header('Photo notes · American Robin')
    await user.click(screen.getByRole('button', { name: 'Enlarge' }))

    const viewer = within(screen.getByRole('dialog', { name: /several_birds_test.jpg/ }))
    expect(viewer.getByText('1 American Robin')).toBeInTheDocument()
    await user.click(viewer.getByRole('button', { name: 'Next bird' }))
    expect(viewer.getByText('2 Blue Jay')).toBeInTheDocument()

    expect(viewer.getByRole('button', { name: 'Zoom out' })).toBeDisabled()
    await user.click(viewer.getByRole('button', { name: 'Zoom in' }))
    expect(viewer.getByRole('button', { name: 'Zoom out' })).toBeEnabled()
    await user.keyboard('0')
    expect(viewer.getByRole('button', { name: 'Zoom out' })).toBeDisabled()

    await user.click(viewer.getByRole('button', { name: 'Hide boxes' }))
    expect(viewer.queryByRole('button', { name: 'Bird 2: Blue Jay' })).not.toBeInTheDocument()
    await user.click(viewer.getByRole('button', { name: 'Show boxes' })) // it is remembered

    await user.click(viewer.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await header('Photo notes · Blue Jay')).toBeInTheDocument() // the choice stays
  })

  it('a photo without birds can be enlarged too', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos/3')
    await user.click(await screen.findByRole('button', { name: 'Enlarge' }))
    const viewer = within(screen.getByRole('dialog'))
    expect(viewer.getByRole('button', { name: 'Zoom in' })).toBeEnabled()
    expect(viewer.queryByRole('button', { name: 'Zoom to bird' })).not.toBeInTheDocument()
  })

  it('a bird that is too blurry does not count, and can still get a name', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos/1')
    expect(await screen.findByText('seen 3×')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Too blurry' }))
    expect(await screen.findByText('seen 2×')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'TOO BLURRY.' })).toBeDisabled()
    expect(screen.getByRole('button', { name: /\(too blurry\)$/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Pick another' }))
    await user.type(screen.getByLabelText('Search all birds'), 'american robin')
    await user.click(await screen.findByRole('button', { name: /^\W*American Robin$/ }))
    expect(await screen.findByText('seen 3×')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /\(too blurry\)$/ })).toBeNull()
  })

  it('a sure bird is SPOTTED. without a click, until it is not a bird', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos/1')
    await header('Photo notes · American Robin')
    expect(await screen.findByText('seen 3×')).toBeInTheDocument()

    expect(screen.getByRole('button', { name: 'SPOTTED.' })).toBeDisabled()

    // Not a bird after all: it leaves the sightings.
    await user.click(screen.getByRole('button', { name: 'Not a bird' }))
    expect(await screen.findByText('seen 2×')).toBeInTheDocument()
  })

  it('an unsure bird joins the sightings once it is confirmed', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos/2?bird=22')
    await header('Photo notes · Blue Jay')
    expect(screen.queryByText(/^seen/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'I SPOTTED IT.' }))
    expect(await screen.findByText('seen 1×')).toBeInTheDocument()
    expect(screen.getByText('Spotted: Blue Jay.')).toBeInTheDocument() // the live region
    expect(screen.getByRole('button', { name: 'SPOTTED.' })).toBeDisabled()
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
    expect(await screen.findByRole('button', { name: 'SPOTTED.' })).toBeDisabled()
  })

  it('shows a short message and changes nothing when saving fails', async () => {
    const user = userEvent.setup()
    signInTestUser()
    server.use(
      http.patch('/api/detections/:id', () =>
        HttpResponse.json({ detail: 'Something broke.' }, { status: 500 }),
      ),
    )
    renderApp('/photos/2?bird=22')
    await header('Photo notes · Blue Jay')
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

  it('opens the bird named in the address', async () => {
    signInTestUser()
    renderApp('/photos/2?bird=22')
    expect(await header('Photo notes · Blue Jay')).toBeInTheDocument()
  })

  it('shows the place and lets the user change it', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos/1')
    await header('Photo notes · American Robin')
    expect(screen.getByText('Seattle, Washington')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Change place' }))
    await user.type(screen.getByLabelText('Place'), 'portl')
    await user.click(await screen.findByRole('button', { name: 'Portland, Oregon' }))
    expect(await screen.findByText('Place: Portland, Oregon.')).toBeInTheDocument()
    expect(screen.getByText('Portland, Oregon')).toBeInTheDocument()
  })

  it('says a photo is still being identified, and fills in by itself', async () => {
    signInTestUser()
    const photo = userData(TEST_USER.id).photos[0]
    photo.status = 'PENDING'
    const birds = photo.detections
    photo.detections = []
    renderApp('/photos/1')
    expect(await header('Photo notes · Identifying…')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    photo.status = 'CLASSIFIED'
    photo.detections = birds
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'Photo notes · American Robin' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument()
  })

  it('leads to the other photos of the list it was opened from, enlarged or not', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/photos?sort=oldest') // photos 4, 1, 3, 2
    await user.click(await screen.findByRole('link', { name: /^Photo notes: American Robin$/ }))
    await header('Photo notes · American Robin')
    await user.click(await screen.findByRole('button', { name: 'Next photo' }))
    expect(await header('Photo notes · No bird found')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Enlarge' }))
    const viewer = () => within(screen.getByRole('dialog'))
    expect(await viewer().findByText('3 of 4')).toBeInTheDocument()
    await waitFor(() =>
      expect(viewer().getByRole('button', { name: 'Previous photo' })).toHaveAttribute(
        'aria-disabled',
        'false',
      ),
    )
    await user.keyboard('{ArrowLeft}')
    expect(await viewer().findByText('1 American Robin')).toBeInTheDocument()
    await user.click(viewer().getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Back to My photos' }))
    expect(await screen.findByLabelText('Sort by')).toHaveValue('oldest')
  })
})
