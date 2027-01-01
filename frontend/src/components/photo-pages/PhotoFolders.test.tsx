import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FolderScan } from '../../lib/desktop'
import { server } from '../../mocks/server'
import { TEST_USER, userData } from '../../mocks/state'
import { renderApp, signInTestUser } from '../../test/renderApp'

const photo = (name: string) => ({
  sha256: `sha-${name}`, // see the mock's hashOf
  name,
  size: 12 * 1024 * 1024,
  lastModified: 1,
})
const photos = () => userData(TEST_USER.id).photos
const card = async () => within(await screen.findByRole('region', { name: 'Photo folders' }))

let scan: FolderScan
const addFolder = vi.fn()
const removeFolder = vi.fn()

// A desktop app whose folder has one photo the user already has, and two new ones.
beforeEach(() => {
  localStorage.clear()
  signInTestUser()
  scan = { folders: [], photos: [], skipped: 0 }
  addFolder.mockImplementation(async () => {
    const name = photos()[0].original_name
    scan = {
      folders: [{ path: 'C:\\Pictures\\Birds', count: 3, missing: false }],
      photos: [photo(name), photo('new1.jpg'), photo('new2.jpg')],
      skipped: 0,
    }
    return true
  })
  removeFolder.mockImplementation(async () => {
    scan = { folders: [], photos: [], skipped: 0 }
  })
  window.birdDesktop = {
    addFolder,
    addDropped: async () => false,
    removeFolder,
    scan: async () => scan,
    onProgress: () => () => {},
  }
  // The address of an original belongs to the desktop app, not to the backend.
  const toBackend = globalThis.fetch
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) =>
    String(input).startsWith('bird-photo://')
      ? new Response('photo', { headers: { 'Content-Type': 'image/jpeg' } })
      : toBackend(input, init),
  )
})
afterEach(() => {
  delete window.birdDesktop
  vi.restoreAllMocks()
})

describe('photo folders', () => {
  it('are only there in the desktop app', async () => {
    delete window.birdDesktop
    renderApp('/identify')
    await screen.findByText('HOW IT WORKS')
    expect(screen.queryByRole('region', { name: 'Photo folders' })).toBeNull()
  })

  it('adding one identifies the new photos and links them', async () => {
    const user = userEvent.setup()
    const before = photos().length
    renderApp('/identify')
    await user.click((await card()).getByRole('button', { name: 'Add a photo folder' }))
    expect(await (await card()).findByText('Birds')).toBeInTheDocument()
    await waitFor(() => expect(photos()).toHaveLength(before + 2))
    await waitFor(() =>
      expect(photos().find((p) => p.original_name === 'new2.jpg')?.linked_sha256).toBe(
        'sha-new2.jpg',
      ),
    )
    await waitFor(async () =>
      expect((await card()).queryByRole('button', { name: /^Identify/ })).toBeNull(),
    )
  })

  it("removes the app's copies of photos in the folder only when asked", async () => {
    const user = userEvent.setup()
    await addFolder()
    renderApp('/identify')
    const text = await (await card()).findByText(/1 photo in your folders is also stored/)
    expect(text).toHaveTextContent('(12 MB)')
    expect(photos()[0].linked_sha256).toBeUndefined()
    await user.click(screen.getByRole('button', { name: "Remove the app's copies" }))
    await waitFor(() =>
      expect(photos()[0].linked_sha256).toBe(photo(photos()[0].original_name).sha256),
    )
    await waitFor(() => expect(screen.queryByText(/also stored/)).toBeNull())
  })

  it('a photo deleted in the app is not offered as new again', async () => {
    const user = userEvent.setup()
    await addFolder()
    const first = photos()[0]
    first.linked_sha256 = photo(first.original_name).sha256
    renderApp(`/photos/${first.id}`)
    await user.click(await screen.findByRole('button', { name: 'Delete photo' }))
    expect(screen.getByText(/The photo in your folder stays/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Yes, delete it' }))
    await screen.findByRole('heading', { level: 1, name: /^My photos/ })
    await user.click(screen.getByRole('link', { name: 'IDENTIFY' }))
    expect(
      await (await card()).findByRole('button', { name: 'Identify 2 new photos' }),
    ).toBeInTheDocument()
  })

  it('a shot the user has from another file is offered once, not every time', async () => {
    const user = userEvent.setup()
    await addFolder()
    server.use(
      http.post('/api/photos', () =>
        HttpResponse.json({ detail: 'You already have this photo.', photo_id: 1 }, { status: 409 }),
      ),
    )
    renderApp('/identify')
    await user.click(await (await card()).findByRole('button', { name: 'Identify 2 new photos' }))
    await waitFor(async () =>
      expect((await card()).queryByRole('button', { name: /^Identify/ })).toBeNull(),
    )
    await user.click((await card()).getByRole('button', { name: 'Add a photo folder' }))
    await waitFor(() => expect(addFolder).toHaveBeenCalledTimes(2))
    expect((await card()).queryByRole('button', { name: /^Identify/ })).toBeNull()
  })

  it('says how many files the app cannot use', async () => {
    await addFolder()
    scan.skipped = 4
    renderApp('/identify')
    expect(await (await card()).findByText(/^4 files are left out/)).toBeInTheDocument()
  })

  it('a folder can be taken off the list', async () => {
    const user = userEvent.setup()
    await addFolder()
    renderApp('/identify')
    await user.click(await (await card()).findByRole('button', { name: 'Remove' }))
    expect(removeFolder).toHaveBeenCalledWith('C:\\Pictures\\Birds')
    await waitFor(() => expect(screen.queryByText('Birds')).toBeNull())
  })
})
