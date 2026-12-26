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
import type { PhotoSearch } from '../api/photos'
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
    expect((await listPhotos({ show: 'review' })).items.map((p) => p.id)).toEqual([2])
    expect((await listPhotos({ show: 'spotted' })).items.map((p) => p.id)).toEqual([1, 2])
    expect((await listPhotos({ show: 'nobird' })).items.map((p) => p.id)).toEqual([3])
    const ids = async (search: PhotoSearch) => (await listPhotos(search)).items.map((p) => p.id)
    expect(await ids({ species: 'turdus_migratorius' })).toEqual([1, 2])
    expect(await ids({ q: 'cardinal' })).toEqual([2])
    expect(await ids({ q: 'seattle' })).toEqual([1])
    expect(await ids({ sort: 'oldest' })).toEqual([4, 1, 3, 2])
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
    const count = async (id: string) =>
      (await listSightings()).find((r) => r.species_id === id)?.count ?? 0
    const [, jay] = (await fetchPhoto(2)).detections // the model was unsure
    expect(await count('cyanocitta_cristata')).toBe(0)
    const confirmed = await reviewDetection(jay.id, 'confirm')
    expect(confirmed.review_status).toBe('CONFIRMED')
    expect(await count('cyanocitta_cristata')).toBe(1)

    const corrected = await reviewDetection(jay.id, 'correct', 'agelaius_phoeniceus')
    expect(corrected.review_status).toBe('CORRECTED')
    expect(corrected.confirmed?.species_id).toBe('agelaius_phoeniceus')
    expect(await count('cyanocitta_cristata')).toBe(0)
    expect(await count('agelaius_phoeniceus')).toBe(1)

    expect((await reviewDetection(jay.id, 'reject')).review_status).toBe('REJECTED')
    expect((await reviewDetection(jay.id, 'undo')).review_status).toBe('UNREVIEWED')
    expect(await count('agelaius_phoeniceus')).toBe(0)
    await expect(reviewDetection(jay.id, 'correct', 'unknown_bird')).rejects.toMatchObject({
      status: 400,
    })
    await expect(reviewDetection(99999, 'confirm')).rejects.toMatchObject({ status: 404 })
  })

  it('counts a sure bird without a review, until it is rejected', async () => {
    await signIn()
    const count = async () =>
      (await listSightings()).find((r) => r.species_id === 'cardinalis_cardinalis')!.count
    const before = await count()
    const cardinal = (await fetchPhoto(2)).detections[2]
    await reviewDetection(cardinal.id, 'confirm')
    expect(await count()).toBe(before) // it was already there: not counted twice
    await reviewDetection(cardinal.id, 'reject')
    expect(await count()).toBe(before - 1)
  })

  it('answers 409 with the photo the user already has, unless both are kept', async () => {
    await signIn()
    const file = jpeg('one_bird_test.jpg')
    await expect(uploadPhoto(file)).rejects.toMatchObject({ status: 409, photoId: 1 })
    expect((await uploadPhoto(file, undefined, { keepDuplicate: true })).id).toBeGreaterThan(4)
  })

  it('adds and removes manual sightings; delete removes photo sightings', async () => {
    await signIn()
    let rows = await addSighting('turdus_migratorius')
    expect(rows.find((r) => r.species_id === 'turdus_migratorius')).toMatchObject({
      count: 4,
      manual_count: 2,
    })
    rows = await removeSighting('turdus_migratorius')
    expect(rows.find((r) => r.species_id === 'turdus_migratorius')).toMatchObject({
      count: 3,
      manual_count: 1,
    })
    await removeSighting('turdus_migratorius')
    await expect(removeSighting('turdus_migratorius')).rejects.toMatchObject({
      status: 409,
      detail: 'There is no sighting to remove.',
    })
    await expect(addSighting('nope')).rejects.toMatchObject({ status: 400 })

    await deletePhoto(1) // its robin sighting goes with it
    await deletePhoto(2)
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
