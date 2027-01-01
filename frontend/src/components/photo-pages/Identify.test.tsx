import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../../mocks/server'
import { mockSettings, TEST_USER, userData } from '../../mocks/state'
import { renderApp, signInTestUser } from '../../test/renderApp'

// jsdom has no object URLs: fake the two functions the page uses for the preview.
beforeEach(() => {
  let counter = 0
  URL.createObjectURL = vi.fn(() => `blob:preview${counter++}`)
  URL.revokeObjectURL = vi.fn()
  mockSettings.uploadDelayMs = 0
  signInTestUser()
})

const jpeg = (name: string) => new File(['x'], name, { type: 'image/jpeg' })

describe('Identify', () => {
  it('shows the cards and keeps the button off until a file is chosen', async () => {
    renderApp('/identify')
    expect(await screen.findByText('Drop a bird photo here, or choose one')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'IDENTIFY IT.' })).toBeDisabled()
    expect(screen.getByText('HOW IT WORKS')).toBeInTheDocument()
    expect(screen.getByText(/Close, sharp and side-on/)).toBeInTheDocument()
    expect(screen.getByLabelText('Take a photo')).toHaveAttribute('capture', 'environment')
    // The seed data has photos, so the recent prints are there.
    expect(
      await screen.findByRole('link', { name: 'Photo notes: one_bird_test.jpg' }),
    ).toHaveAttribute('href', '/photos/1')
  })

  it('refuses a file over 20 MB before uploading', async () => {
    const user = userEvent.setup()
    renderApp('/identify')
    const big = jpeg('big.jpg')
    Object.defineProperty(big, 'size', { value: 21 * 1024 * 1024 })
    await user.upload(await screen.findByLabelText('Choose a photo'), big)
    expect(await screen.findByText('That file is larger than 20 MB.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'IDENTIFY IT.' })).toBeDisabled()
  })

  it('refuses a file that is not JPEG or PNG', async () => {
    renderApp('/identify')
    const input = await screen.findByLabelText('Choose a photo')
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'bird.gif', { type: 'image/gif' })] },
    })
    expect(
      await screen.findByText('Only JPEG, PNG and Fujifilm raw (.RAF) photos can be identified.'),
    ).toBeInTheDocument()
  })

  it('shows a preview with the file name and lets you choose another', async () => {
    const user = userEvent.setup()
    renderApp('/identify')
    await user.upload(await screen.findByLabelText('Choose a photo'), jpeg('robin.jpg'))
    expect(screen.getByAltText('Preview: robin.jpg')).toBeInTheDocument()
    expect(screen.getByText('robin.jpg')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Choose another' })).toBeEnabled()
    await user.upload(screen.getByLabelText('Choose a photo'), jpeg('second.jpg'))
    expect(screen.getByText('second.jpg')).toBeInTheDocument()
    expect(URL.revokeObjectURL).toHaveBeenCalled() // the first preview was released
  })

  it('accepts a dropped file', async () => {
    renderApp('/identify')
    const hint = await screen.findByText('Drop a bird photo here, or choose one')
    fireEvent.drop(hint, { dataTransfer: { files: [jpeg('dropped.jpg')] } })
    expect(await screen.findByText('dropped.jpg')).toBeInTheDocument()
  })

  it('uploads and goes to the Photo notes page', async () => {
    const user = userEvent.setup()
    renderApp('/identify')
    await user.upload(await screen.findByLabelText('Choose a photo'), jpeg('robin.jpg'))
    await user.click(screen.getByRole('button', { name: 'IDENTIFY IT.' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Photo notes · American Robin' }),
    ).toBeInTheDocument()
  })

  it('keeps uploading while another page is open, and opens the photo after coming back', async () => {
    const user = userEvent.setup()
    mockSettings.uploadDelayMs = 300
    renderApp('/identify')
    await user.upload(await screen.findByLabelText('Choose a photo'), jpeg('robin.jpg'))
    await user.click(screen.getByRole('button', { name: 'IDENTIFY IT.' }))
    await user.click(screen.getByRole('link', { name: 'How to use' }))
    await user.click(screen.getByRole('link', { name: 'IDENTIFY' }))
    expect(screen.getByRole('button', { name: 'IDENTIFYING…' })).toBeDisabled()
    expect(screen.getByAltText('Preview: robin.jpg')).toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Photo notes · American Robin' }),
    ).toBeInTheDocument()
  })

  it('says a photo is done when it finished while another page was open', async () => {
    const user = userEvent.setup()
    mockSettings.uploadDelayMs = 50
    renderApp('/identify')
    await user.upload(await screen.findByLabelText('Choose a photo'), jpeg('robin.jpg'))
    await user.click(screen.getByRole('button', { name: 'IDENTIFY IT.' }))
    await user.click(screen.getByRole('link', { name: 'How to use' }))
    const photos = userData(TEST_USER.id).photos
    await waitFor(() => expect(photos.some((p) => p.original_name === 'robin.jpg')).toBe(true))
    await new Promise((resolve) => setTimeout(resolve, 150)) // the answer reaches the queue
    await user.click(screen.getByRole('link', { name: 'IDENTIFY' }))
    expect(await screen.findByText('robin.jpg is done. Find it in My photos.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'IDENTIFY IT.' })).toBeDisabled()
  })

  it('asks before a log out drops an upload', async () => {
    const user = userEvent.setup()
    mockSettings.uploadDelayMs = 2000
    renderApp('/identify')
    await user.upload(await screen.findByLabelText('Choose a photo'), jpeg('robin.jpg'))
    await user.click(screen.getByRole('button', { name: 'IDENTIFY IT.' }))
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('1 photo has not finished uploading')
    await user.click(screen.getByRole('button', { name: 'Keep uploading' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'IDENTIFYING…' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Log out' }))
    await user.click(screen.getByRole('button', { name: 'Yes, log out' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument()
  })

  it('a failed identification still opens the photo, which says it did not finish', async () => {
    const user = userEvent.setup()
    renderApp('/identify')
    await user.upload(await screen.findByLabelText('Choose a photo'), jpeg('fail.jpg'))
    await user.click(screen.getByRole('button', { name: 'IDENTIFY IT.' }))
    expect(await screen.findByText("Didn't finish")).toBeInTheDocument()
  })

  it('shows the backend sentence when the upload is refused and keeps the file', async () => {
    const user = userEvent.setup()
    const { http, HttpResponse } = await import('msw')
    const { server } = await import('../../mocks/server')
    server.use(
      http.post('/api/photos', () =>
        HttpResponse.json({ detail: 'That file is larger than 20 MB.' }, { status: 413 }),
      ),
    )
    renderApp('/identify')
    await user.upload(await screen.findByLabelText('Choose a photo'), jpeg('robin.jpg'))
    await user.click(screen.getByRole('button', { name: 'IDENTIFY IT.' }))
    expect(await screen.findByText('That file is larger than 20 MB.')).toBeInTheDocument()
    expect(screen.getByText('robin.jpg')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'IDENTIFY IT.' })).toBeEnabled())
  })
})

describe('Identify, place and duplicates', () => {
  const identify = async (name: string) => {
    const user = userEvent.setup()
    await user.upload(await screen.findByLabelText('Choose a photo'), jpeg(name))
    await user.click(screen.getByRole('button', { name: 'IDENTIFY IT.' }))
    return user
  }

  it('sends the chosen place along and remembers it', async () => {
    const user = userEvent.setup()
    const { unmount } = renderApp('/identify')
    await user.type(await screen.findByLabelText('Where was it taken?'), 'seat')
    await user.click(await screen.findByRole('button', { name: 'Seattle, Washington' }))
    await identify('robin.jpg')
    await screen.findByRole('heading', { level: 1, name: 'Photo notes · American Robin' })
    expect(userData(TEST_USER.id).photos[0].place).toBe('Seattle, Washington')
    unmount()

    renderApp('/identify')
    expect(await screen.findByText('Seattle, Washington')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear place' }))
    expect(screen.getByLabelText('Where was it taken?')).toHaveValue('')
  })

  it('says a photo is already there and skips it', async () => {
    renderApp('/identify')
    const user = await identify('one_bird_test.jpg')
    expect(await screen.findByText('You already have this photo.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See it' })).toHaveAttribute('href', '/photos/1')
    await user.click(screen.getByRole('button', { name: 'Skip it' }))
    expect(screen.queryByText('You already have this photo.')).not.toBeInTheDocument()
    expect(screen.getByText('Drop a bird photo here, or choose one')).toBeInTheDocument()
    expect(userData(TEST_USER.id).photos).toHaveLength(4)
  })

  it('keeps both copies when asked', async () => {
    renderApp('/identify')
    const user = await identify('one_bird_test.jpg')
    await user.click(await screen.findByRole('button', { name: 'Keep both' }))
    await screen.findByRole('heading', { level: 1, name: 'Photo notes · American Robin' })
    expect(userData(TEST_USER.id).photos).toHaveLength(5)
  })
})

// Choosing several photos (or a folder) starts the folder upload by itself.
describe('Identify, folder upload', () => {
  const choose = async (label: string, files: File[]) =>
    fireEvent.change(await screen.findByLabelText(label), { target: { files } })
  const card = () => screen.findByRole('region', { name: 'Folder upload' })
  const row = (name: string) => screen.getByText(name).closest('li') as HTMLElement

  it('uploads every chosen photo and says what was found on each', async () => {
    renderApp('/identify')
    await choose('Choose a photo', [
      jpeg('robin.jpg'),
      jpeg('multi.jpg'),
      jpeg('empty.jpg'),
      jpeg('fail.jpg'),
    ])
    const batch = within(await card())
    expect(
      await batch.findByText('3 of 4 identified · 1 needs review · 1 without an answer'),
    ).toBeInTheDocument()
    expect(within(row('robin.jpg')).getByText('American Robin')).toBeInTheDocument()
    expect(within(row('multi.jpg')).getByText(/3 birds/)).toBeInTheDocument()
    expect(within(row('empty.jpg')).getByText('No bird found')).toBeInTheDocument()
    // The model did not answer: the photo is uploaded all the same, and its row is a link.
    expect(within(row('fail.jpg')).getByText("Model didn't answer")).toBeInTheDocument()
    expect(within(row('fail.jpg')).getByRole('link')).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/photos\/\d+$/),
    )

    expect(batch.getByRole('progressbar', { name: 'Photos done' })).toHaveAttribute(
      'aria-valuenow',
      '4',
    )
    expect(batch.getByRole('link', { name: "Review today's" })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/review\?day=\d{4}-\d\d-\d\d$/),
    )
    expect(batch.getByRole('link', { name: 'My photos' })).toHaveAttribute('href', '/photos')
    expect(batch.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument()
    expect(screen.getByText('Finished. 3 of 4 photos identified.')).toBeInTheDocument()
    // No preview pictures are made for a batch, and the single upload stays as it was.
    expect(URL.createObjectURL).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'IDENTIFY IT.' })).toBeDisabled()
  })

  it('says after a batch how many groups were made, with a link', async () => {
    renderApp('/identify')
    const now = (id: number) => ({ ...photos().find((p) => p.id === id), group_id: 3 })
    const photos = () => userData(TEST_USER.id).photos
    server.use(
      http.post('/api/photos/current', async ({ request }) => {
        const { photo_ids: ids } = (await request.json()) as { photo_ids: number[] }
        return HttpResponse.json({ items: ids.map((id) => now(id)) })
      }),
    )
    await choose('Choose a photo', [jpeg('robin.jpg'), jpeg('robin2.jpg')])
    const batch = within(await card())
    expect(await batch.findByText(/1 group made\./)).toBeInTheDocument()
    expect(batch.getByRole('link', { name: 'See the groups' })).toHaveAttribute(
      'href',
      '/photos/groups',
    )
  })

  it('counts a new bird as spotted without a reload', async () => {
    userData(TEST_USER.id).photos.length = 0
    userData(TEST_USER.id).sightings.length = 0
    renderApp('/identify')
    expect(await screen.findByText(/SPOTTED 0/i)).toBeInTheDocument()
    await choose('Choose a photo', [jpeg('robin.jpg'), jpeg('empty.jpg')])
    expect(await screen.findByText(/SPOTTED 1/i)).toBeInTheDocument()
  })

  it('loads the recent prints again as photos finish', async () => {
    // Start without photos: the seed photos carry later dates and would stay in front.
    userData(TEST_USER.id).photos.length = 0
    renderApp('/identify')
    await choose('Choose a photo', [jpeg('robin.jpg'), jpeg('multi.jpg')])
    expect(await screen.findByRole('link', { name: 'Photo notes: robin.jpg' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Review: multi.jpg' })).toBeInTheDocument()
  })

  it('shows an upload the server refused, and retries it', async () => {
    const user = userEvent.setup()
    server.use(
      http.post('/api/photos', async ({ request }) => {
        const file = (await request.clone().formData()).get('file') as File
        if (!file.name.includes('broken')) return undefined // the usual handler answers
        return HttpResponse.json({ detail: 'The photo could not be read.' }, { status: 400 })
      }),
    )
    renderApp('/identify')
    await choose('Choose a photo', [jpeg('robin.jpg'), jpeg('broken.jpg')])
    const batch = within(await card())
    expect(await batch.findByText('1 of 2 identified · 1 failed')).toBeInTheDocument()
    expect(within(row('broken.jpg')).getByText('The photo could not be read.')).toBeInTheDocument()
    expect(screen.getByText('Finished. 1 of 2 photos identified, 1 failed.')).toBeInTheDocument()
    expect(batch.getByRole('button', { name: 'Retry failed' })).toBeInTheDocument()

    server.resetHandlers()
    await user.click(batch.getByRole('button', { name: 'Retry broken.jpg' }))
    expect(await batch.findByText('2 of 2 identified')).toBeInTheDocument()
    expect(batch.queryByRole('button', { name: 'Retry failed' })).not.toBeInTheDocument()
  })

  it('skips files that are not photos and says how many', async () => {
    renderApp('/identify')
    await choose('Choose a photo', [
      jpeg('a.jpg'),
      new File(['x'], 'notes.txt', { type: 'text/plain' }),
      jpeg('b.jpg'),
    ])
    expect(
      await screen.findByText('1 file skipped: not JPEG, PNG or RAF, or over 20 MB'),
    ).toBeInTheDocument()
    expect(await within(await card()).findByText('2 of 2 identified')).toBeInTheDocument()
  })

  it('one photo left after skipping goes the single way', async () => {
    renderApp('/identify')
    await choose('Choose a photo', [
      jpeg('robin.jpg'),
      new File(['x'], 'notes.txt', { type: 'text/plain' }),
    ])
    expect(await screen.findByAltText('Preview: robin.jpg')).toBeInTheDocument()
    expect(screen.getByText(/^1 file skipped/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'IDENTIFY IT.' })).toBeEnabled()
    expect(screen.queryByRole('region', { name: 'Folder upload' })).not.toBeInTheDocument()
  })

  it('a folder starts the upload even with one photo in it, and an empty one says so', async () => {
    renderApp('/identify')
    const folder = await screen.findByLabelText('Choose a folder of photos')
    expect(folder).toHaveAttribute('webkitdirectory')
    expect(screen.getByRole('button', { name: 'Choose a folder' })).toBeEnabled()

    await choose('Choose a folder of photos', [new File(['x'], 'a.txt', { type: 'text/plain' })])
    expect(await screen.findByText('No JPEG, PNG or RAF photos in there.')).toBeInTheDocument()

    await choose('Choose a folder of photos', [jpeg('robin.jpg')])
    expect(await within(await card()).findByText('1 of 1 identified')).toBeInTheDocument()
    expect(screen.queryByText('No JPEG, PNG or RAF photos in there.')).not.toBeInTheDocument()
  })

  it('takes several dropped files, and leaves out one that is already in the list', async () => {
    renderApp('/identify')
    const hint = await screen.findByText('Drop a bird photo here, or choose one')
    const again = new File(['x'], 'a.jpg', { type: 'image/jpeg', lastModified: 7 })
    fireEvent.drop(hint, { dataTransfer: { files: [again, jpeg('b.jpg')] } })
    expect(await within(await card()).findByText('2 of 2 identified')).toBeInTheDocument()

    fireEvent.drop(hint, { dataTransfer: { files: [again, jpeg('c.jpg')] } })
    expect(await screen.findByText('1 already in the list')).toBeInTheDocument()
    expect(await within(await card()).findByText('3 of 3 identified')).toBeInTheDocument()
  })

  it('skips photos that are already there, and keeps one when asked', async () => {
    const user = userEvent.setup()
    renderApp('/identify')
    await choose('Choose a photo', [jpeg('first_time.jpg'), jpeg('one_bird_test.jpg')])
    const batch = within(await card())
    expect(
      await batch.findByText('1 of 2 identified · 1 skipped, already in My photos'),
    ).toBeInTheDocument()
    await user.click(batch.getByRole('button', { name: 'Keep both copies of one_bird_test.jpg' }))
    expect(await batch.findByText('2 of 2 identified')).toBeInTheDocument()
  })

  it('stops, resumes and clears', async () => {
    const user = userEvent.setup()
    mockSettings.uploadDelayMs = 150
    renderApp('/identify')
    const names = ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg', 'f.jpg']
    await choose(
      'Choose a photo',
      names.map((name) => jpeg(name)),
    )
    const batch = within(await card())
    expect(batch.getAllByText('Identifying…')).toHaveLength(4) // four at a time
    expect(batch.getAllByText('Waiting')).toHaveLength(2)

    await user.click(batch.getByRole('button', { name: 'Stop' }))
    expect(batch.getAllByText('Not uploaded')).toHaveLength(6)
    expect(screen.getByText('Stopped. 0 of 6 photos done.')).toBeInTheDocument()

    mockSettings.uploadDelayMs = 0
    await user.click(batch.getByRole('button', { name: 'Resume' }))
    expect(await batch.findByText('6 of 6 identified')).toBeInTheDocument()

    await user.click(batch.getByRole('button', { name: 'Clear' }))
    expect(screen.queryByRole('region', { name: 'Folder upload' })).not.toBeInTheDocument()
  })

  it('keeps uploading while another page is open', async () => {
    const user = userEvent.setup()
    mockSettings.uploadDelayMs = 100
    renderApp('/identify')
    await choose('Choose a photo', [jpeg('a.jpg'), jpeg('b.jpg'), jpeg('c.jpg')])
    await user.click(within(await card()).getByRole('link', { name: 'My photos' }))
    expect(await screen.findByRole('heading', { level: 1, name: /My photos/ })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'IDENTIFY' }))
    expect(await within(await card()).findByText('3 of 3 identified')).toBeInTheDocument()
  })
})
