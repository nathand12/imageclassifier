import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { BOXES, makeDetection } from '../../mocks/seed'
import { TEST_USER, userData } from '../../mocks/state'
import { renderApp, signInTestUser } from '../../test/renderApp'

const data = () => userData(TEST_USER.id)
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const suggestion = () => screen.findByRole('region', { name: /^Suggestion:/ })
const group = (name = /^Group:/) => screen.findByRole('region', { name })
const groupOf = (id: number) => data().groups.get(id)

// Photos 1, 11, 12 and 13 of a robin; only 11 is unsure.
beforeEach(() => {
  signInTestUser()
  const [first] = data().photos.filter((photo) => photo.id === 1)
  for (const id of [11, 12, 13]) {
    data().photos.push({
      ...first,
      id,
      original_name: `burst${id}.jpg`,
      detections: [makeDetection(id * 10, id, 'turdus_migratorius', 0.6, BOXES[0], id === 11)],
    })
  }
})

describe('PhotoGroups', () => {
  it('accepts a suggestion with one click, and undo brings it back apart', async () => {
    const user = userEvent.setup()
    data().suggested = [[1, 11, 12]]
    renderApp('/photos')
    await user.click(await screen.findByRole('button', { name: /^Photo groups.*1 to check/ }))
    const row = within(await suggestion())
    expect(row.getAllByRole('checkbox', { checked: true })).toHaveLength(3)
    await user.click(row.getByRole('button', { name: 'Group these' }))

    const made = within(await group())
    expect(made.getByText(/name from the group/)).toBeInTheDocument() // the unsure one
    expect(screen.getByText('3 photos grouped.')).toBeInTheDocument()
    expect(new Set([1, 11, 12].map(groupOf)).size).toBe(1)
    await user.click(button('Undo'))
    await waitFor(() => expect(screen.queryByRole('region', { name: /^Group:/ })).toBeNull())
    expect(groupOf(1)).toBeUndefined()
  })

  it('leaves out a photo that was clicked', async () => {
    const user = userEvent.setup()
    data().suggested = [[1, 11, 12]]
    renderApp('/photos/groups')
    const row = within(await suggestion())
    await user.click(row.getByRole('checkbox', { name: /burst12/ }))
    await user.click(row.getByRole('button', { name: 'Group these 2' }))
    await group()
    expect(groupOf(11)).toBe(groupOf(1))
    expect(groupOf(12)).toBeUndefined()
  })

  it('is named after every bird on its photos, and each keeps its own name', async () => {
    const other = data().photos.find((photo) => photo.id === 12)!
    other.detections = [
      makeDetection(120, 12, 'cyanocitta_cristata', 0.97, BOXES[0], false),
      makeDetection(121, 12, 'cardinalis_cardinalis', 0.4, BOXES[1], true),
    ]
    for (const id of [1, 13, 12]) data().groups.set(id, 5)
    renderApp('/photos/groups')
    const row = within(await group(/^Group: American Robin, Blue Jay \+ 1 to check, 3 photos/))
    expect(row.queryByRole('button', { name: 'Change the bird' })).toBeNull() // which one?
  })

  it('refuses a suggestion, and groups all of them at once', async () => {
    const user = userEvent.setup()
    data().suggested = [
      [1, 11],
      [12, 13],
    ]
    renderApp('/photos/groups')
    await user.click((await screen.findAllByRole('button', { name: 'Keep apart' }))[0])
    await waitFor(() => expect(data().suggested).toEqual([[12, 13]]))
    await waitFor(() =>
      expect(screen.getAllByRole('region', { name: /^Suggestion:/ })).toHaveLength(1),
    )
    await user.click(button('Undo'))
    await user.click(await screen.findByRole('button', { name: 'Group all 2' }))
    expect(await screen.findByText('2 groups made.')).toBeInTheDocument()
    expect(await screen.findAllByRole('region', { name: /^Group:/ })).toHaveLength(2)
    await user.click(button('Undo')) // both at once
    await waitFor(() => expect(data().groups.size).toBe(0))
  })

  it('takes a photo out, splits a group and adds a photo', async () => {
    const user = userEvent.setup()
    for (const id of [1, 2, 11, 12]) data().groups.set(id, 5)
    renderApp('/photos/groups')
    let row = within(await group())
    await user.click(row.getByRole('checkbox', { name: /burst11/ }))
    await user.click(row.getByRole('checkbox', { name: /burst12/ }))
    await user.click(row.getByRole('button', { name: 'Make these a separate group' }))
    await waitFor(() => expect(screen.getAllByRole('region', { name: /^Group:/ })).toHaveLength(2))
    expect(groupOf(11)).toBe(groupOf(12))
    expect(groupOf(11)).not.toBe(groupOf(1))
    await user.click(button('Undo'))
    await waitFor(() => expect(screen.getAllByRole('region', { name: /^Group:/ })).toHaveLength(1))

    row = within(await group())
    await user.click(row.getByRole('checkbox', { name: /burst12/ }))
    await user.click(row.getByRole('button', { name: 'Take out 1' }))
    await waitFor(() => expect(groupOf(12)).toBeUndefined())
    row = within(await group(/3 photos/))
    await user.click(row.getByRole('button', { name: 'Add photos' }))
    await user.click(await row.findByRole('checkbox', { name: /^Add .*burst12/ }))
    await group(/4 photos/)
    expect(groupOf(12)).toBe(groupOf(1))
  })

  it('changes the bird of a whole group', async () => {
    const user = userEvent.setup()
    for (const id of [1, 11]) data().groups.set(id, 5)
    renderApp('/photos/groups')
    await user.click(within(await group()).getByRole('button', { name: 'Change the bird' }))
    await user.type(screen.getByLabelText('Search all birds'), 'blue jay')
    await user.click(await screen.findByRole('button', { name: /Blue Jay/ }))
    await group(/Blue Jay/)
    expect(data().photos.find((photo) => photo.id === 1)!.detections[0].confirmed_species).toBe(
      'cyanocitta_cristata',
    )
  })

  it('opens from the card of a photo, shows only that group and enlarges its photos', async () => {
    const user = userEvent.setup()
    for (const id of [1, 11]) data().groups.set(id, 5)
    for (const id of [2, 12]) data().groups.set(id, 6)
    renderApp('/photos')
    const links = await screen.findAllByRole('link', { name: '2 photos together' })
    await user.click(links.find((link) => link.getAttribute('href')?.endsWith('group=5'))!)
    const row = within(await group())
    expect(screen.getAllByRole('region', { name: /^Group:/ })).toHaveLength(1)
    await user.click(row.getByRole('button', { name: 'Enlarge burst11.jpg' }))
    expect(screen.getByRole('dialog', { name: 'Enlarged photo: burst11.jpg' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('link', { name: 'All groups' }))
    await waitFor(() => expect(screen.getAllByRole('region', { name: /^Group:/ })).toHaveLength(2))
  })

  it("says on a photo's own page where the name comes from", async () => {
    for (const id of [1, 11]) data().groups.set(id, 5)
    renderApp('/photos/11')
    expect(await screen.findByRole('heading', { name: 'Same bird' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '2 photos together' })).toHaveAttribute(
      'href',
      '/photos/groups?group=5',
    )
    expect(button('SPOTTED.')).toBeDisabled()
    expect(screen.queryByText('CONFIDENCE:')).toBeNull()
  })
})
