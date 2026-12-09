import { describe, expect, it } from 'vitest'
import { loginUser, logoutUser, fetchMe, registerUser } from '../api/auth'
import { fetchBird, searchBirds } from '../api/birds'
import {
  deletePhoto,
  fetchPhoto,
  listPhotos,
  reclassifyPhoto,
  reviewDetection,
  uploadPhoto,
} from '../api/photos'
import { addSighting, listSightings, removeSighting } from '../api/sightings'
import { TEST_USER } from './state'

const signIn = () => loginUser({ email: TEST_USER.email, password: TEST_USER.password })
const jpeg = (name: string) => new File(['x'], name, { type: 'image/jpeg' })

describe('mock API', () => {
  it('starts signed out; login, me and logout really switch state', async () => {
    await expect(fetchMe()).rejects.toMatchObject({ status: 401 })
    await signIn()
    expect((await fetchMe()).username).toBe(TEST_USER.username)
    await logoutUser()
    await expect(fetchMe()).rejects.toMatchObject({ status: 401 })
  })

  it('registers (400 / 409 included) without signing in', async () => {
    await expect(
      registerUser({ username: 'ab', email: 'nope', password: 'short' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      registerUser({ username: 'newbie', email: TEST_USER.email, password: 'a-long-password-1' }),
    ).rejects.toMatchObject({ status: 409, detail: 'That email is already in use.' })
    const user = await registerUser({
      username: 'newbie',
      email: 'new@example.com',
      password: 'a-long-password-1',
    })
    expect(user.id).toBeGreaterThan(1)
    await expect(fetchMe()).rejects.toMatchObject({ status: 401 })
  })

  it('serves birds: one, a page, search and habitat filter, 404', async () => {
    await signIn()
    expect((await fetchBird('turdus_migratorius')).common_name).toBe('American Robin')
    await expect(fetchBird('nope')).rejects.toMatchObject({
      status: 404,
      detail: "We couldn't find that bird.",
    })
    const first = await searchBirds({ limit: 10 })
    expect(first.items).toHaveLength(10)
    expect(first.next_cursor).toBe('10')
    expect(first.total).toBeGreaterThan(24)
    const second = await searchBirds({ limit: 10, cursor: first.next_cursor })
    expect(second.items[0].id).not.toBe(first.items[0].id)
    const robins = await searchBirds({ q: 'TURDUS MIGR' })
    expect(robins.items.map((b) => b.id)).toEqual(['turdus_migratorius'])
    const marine = await searchBirds({ habitat: 'marine' })
    expect(marine.items.every((b) => b.habitat_primary === 'Marine')).toBe(true)
    await expect(searchBirds({ limit: 500 })).rejects.toMatchObject({ status: 400 })
  })

  it('has the four seeded photos and filters them', async () => {
    await signIn()
    expect((await listPhotos()).total).toBe(4)
    expect((await listPhotos({ show: 'review' })).items.map((p) => p.id).sort()).toEqual([1, 2])
    expect((await listPhotos({ show: 'spotted' })).items.map((p) => p.id)).toEqual([2])
    expect((await listPhotos({ show: 'nobird' })).items.map((p) => p.id)).toEqual([3])
    expect((await listPhotos({ species: 'turdus_migratorius' })).items.map((p) => p.id)).toEqual([
      2,
    ])
    await expect(fetchPhoto(999)).rejects.toMatchObject({ status: 404 })
  })

  it('uploads with the file name picking the variant, and retries a failed photo', async () => {
    await signIn()
    const one = await uploadPhoto(jpeg('robin.jpg'))
    expect(one.detections).toHaveLength(1)
    expect((await uploadPhoto(jpeg('multi.jpg'))).detections).toHaveLength(3)
    expect((await uploadPhoto(jpeg('empty.jpg'))).detections).toHaveLength(0)
    const failed = await uploadPhoto(jpeg('fail.jpg'))
    expect(failed.status).toBe('FAILED')
    expect((await reclassifyPhoto(failed.id)).status).toBe('CLASSIFIED')
    await expect(reclassifyPhoto(failed.id)).rejects.toMatchObject({ status: 409 })
    await expect(
      uploadPhoto(new File(['x'], 'a.gif', { type: 'image/gif' })),
    ).rejects.toMatchObject({ status: 415 })
  })

  it('review actions change the detection and the sightings', async () => {
    await signIn()
    const before = (await listSightings()).find((r) => r.species_id === 'cardinalis_cardinalis')!
    const detection = (await fetchPhoto(2)).detections[2] // the cardinal
    const confirmed = await reviewDetection(detection.id, 'confirm')
    expect(confirmed.review_status).toBe('CONFIRMED')
    expect(
      (await listSightings()).find((r) => r.species_id === 'cardinalis_cardinalis')!.count,
    ).toBe(before.count + 1)

    const corrected = await reviewDetection(detection.id, 'correct', 'agelaius_phoeniceus')
    expect(corrected.review_status).toBe('CORRECTED')
    expect(corrected.confirmed?.species_id).toBe('agelaius_phoeniceus')
    const rows = await listSightings()
    expect(rows.find((r) => r.species_id === 'cardinalis_cardinalis')!.count).toBe(before.count)
    expect(rows.some((r) => r.species_id === 'agelaius_phoeniceus')).toBe(true)

    expect((await reviewDetection(detection.id, 'reject')).review_status).toBe('REJECTED')
    expect((await reviewDetection(detection.id, 'undo')).review_status).toBe('UNREVIEWED')
    expect((await listSightings()).some((r) => r.species_id === 'agelaius_phoeniceus')).toBe(false)
    await expect(reviewDetection(detection.id, 'correct', 'unknown_bird')).rejects.toMatchObject({
      status: 400,
    })
    await expect(reviewDetection(99999, 'confirm')).rejects.toMatchObject({ status: 404 })
  })

  it('adds and removes manual sightings; delete removes photo sightings', async () => {
    await signIn()
    let rows = await addSighting('turdus_migratorius')
    expect(rows.find((r) => r.species_id === 'turdus_migratorius')).toMatchObject({
      count: 3,
      manual_count: 2,
    })
    rows = await removeSighting('turdus_migratorius')
    expect(rows.find((r) => r.species_id === 'turdus_migratorius')).toMatchObject({
      count: 2,
      manual_count: 1,
    })
    await removeSighting('turdus_migratorius')
    await expect(removeSighting('turdus_migratorius')).rejects.toMatchObject({
      status: 409,
      detail: 'There is no sighting to remove.',
    })
    await expect(addSighting('nope')).rejects.toMatchObject({ status: 400 })

    await deletePhoto(2) // its robin sighting goes with it
    expect((await listSightings()).some((r) => r.species_id === 'turdus_migratorius')).toBe(false)
    await expect(fetchPhoto(2)).rejects.toMatchObject({ status: 404 })
  })

  it('keeps accounts apart: a new user sees no photos or sightings', async () => {
    await registerUser({
      username: 'second',
      email: 'second@example.com',
      password: 'a-long-password-1',
    })
    await loginUser({ email: 'second@example.com', password: 'a-long-password-1' })
    expect((await listPhotos()).total).toBe(0)
    expect(await listSightings()).toEqual([])
  })
})
