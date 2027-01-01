import { describe, expect, it } from 'vitest'
import { BOXES, makeDetection } from '../mocks/seed'
import type { Photo } from '../types/api'
import {
  countUploads,
  fileKey,
  groupLine,
  orderUploads,
  progressLine,
  uploadAnnouncement,
  uploadResult,
} from './uploadQueue'
import type { UploadItem, UploadState } from './uploadQueue'

function photo(id: number, change: Partial<Photo> = {}): Photo {
  return {
    id,
    original_name: `photo${id}.jpg`,
    uploaded_at: '2026-05-01T10:00:00Z',
    taken_at: null,
    camera: null,
    place: null,
    width: 4000,
    height: 3000,
    status: 'CLASSIFIED',
    model_version: 'mock',
    detections: [],
    ...change,
  }
}

const robin = (id: number, unsure = false) =>
  makeDetection(id, 1, 'turdus_migratorius', 0.94, BOXES[0], unsure)

function item(id: number, state: UploadState, change: Partial<UploadItem> = {}): UploadItem {
  return {
    id,
    key: `k${id}`,
    name: `file${id}.jpg`,
    file: null,
    place: null,
    keepDuplicate: false,
    duplicateOf: null,
    state,
    photo: null,
    error: null,
    finished: 0,
    ...change,
  }
}

const NO_COLORS = { primary: [], accent: [] }

describe('fileKey', () => {
  it('is the same for the same name, size and date only', () => {
    const a = new File(['x'], 'a.jpg', { lastModified: 5 })
    expect(fileKey(a)).toBe(fileKey(new File(['y'], 'a.jpg', { lastModified: 5 })))
    expect(fileKey(a)).not.toBe(fileKey(new File(['x'], 'a.jpg', { lastModified: 6 })))
    expect(fileKey(a)).not.toBe(fileKey(new File(['xx'], 'a.jpg', { lastModified: 5 })))
  })
})

describe('uploadResult', () => {
  it('names one bird', () => {
    expect(uploadResult(photo(1, { detections: [robin(1)] }))).toEqual({
      text: 'American Robin',
      kind: 'bird',
      needsReview: false,
    })
  })

  it('counts several birds and says when one needs a look', () => {
    const result = uploadResult(photo(1, { detections: [robin(1), robin(2, true)] }))
    expect(result).toEqual({ text: '2 birds', kind: 'bird', needsReview: true })
  })

  it('takes the name from the group, and needs no look then', () => {
    const unsure = robin(1, true)
    expect(uploadResult(photo(1, { detections: [unsure] })).needsReview).toBe(true)
    const from_group = {
      species_id: 'cyanocitta_cristata',
      common_name: 'Blue Jay',
      scientific_name: 'Cyanocitta cristata',
      colors: NO_COLORS,
    }
    expect(uploadResult(photo(1, { detections: [{ ...unsure, from_group }] }))).toEqual({
      text: 'Blue Jay',
      kind: 'bird',
      needsReview: false,
    })
  })

  it('says when no bird was found', () => {
    expect(uploadResult(photo(1)).text).toBe('No bird found')
  })

  it('says when the model did not answer', () => {
    const result = uploadResult(photo(1, { status: 'FAILED' }))
    expect(result).toEqual({ text: "Model didn't answer", kind: 'unanswered', needsReview: false })
  })
})

describe('groupLine', () => {
  const uploaded = (id: number, change: Partial<Photo>) =>
    item(id, 'done', { photo: photo(id, change) })

  it('counts every group and suggestion once', () => {
    const items = [
      uploaded(1, { group_id: 5 }),
      uploaded(2, { group_id: 5 }),
      uploaded(3, { group_id: 6 }),
      uploaded(4, { suggestion_id: 8 }),
      uploaded(5, { suggestion_id: 8 }),
      item(6, 'waiting'),
    ]
    expect(groupLine(items)).toBe('2 groups made. 1 more to check.')
    expect(groupLine(items.slice(0, 2))).toBe('1 group made.')
    expect(groupLine(items.slice(3))).toBe('1 to check.')
    expect(groupLine(items.slice(5))).toBe('')
  })
})

describe('countUploads and progressLine', () => {
  const items = [
    item(1, 'done', { photo: photo(1, { detections: [robin(1)] }) }),
    item(2, 'done', { photo: photo(2, { detections: [robin(2, true)] }) }),
    item(3, 'done', { photo: photo(3, { status: 'FAILED' }) }),
    item(4, 'failed', { error: 'No.' }),
    item(5, 'uploading'),
    item(6, 'waiting'),
  ]

  it('counts every kind of row', () => {
    expect(countUploads(items)).toEqual({
      total: 6,
      waiting: 1,
      uploading: 1,
      identified: 2,
      needReview: 1,
      unanswered: 1,
      duplicates: 0,
      failed: 1,
      settled: 4,
    })
  })

  it('writes the line and leaves out the parts that are zero', () => {
    expect(progressLine(countUploads(items))).toBe(
      '2 of 6 identified · 1 needs review · 1 without an answer · 1 failed',
    )
    expect(progressLine(countUploads([item(1, 'waiting')]))).toBe('0 of 1 identified')
  })
})

describe('uploadAnnouncement', () => {
  const batch = (done: number, total: number) =>
    Array.from({ length: total }, (_, i) =>
      i < done ? item(i + 1, 'done', { photo: photo(i + 1) }) : item(i + 1, 'waiting'),
    )

  it('is empty without a batch', () => {
    expect(uploadAnnouncement(countUploads([]), false)).toBe('')
  })

  it('changes only at a few steps, not for every photo', () => {
    const said = new Set<string>()
    for (let done = 0; done < 40; done++) {
      said.add(uploadAnnouncement(countUploads(batch(done, 40)), false))
    }
    expect([...said]).toEqual([
      'Uploading 40 photos.',
      '8 of 40 photos done.',
      '16 of 40 photos done.',
      '24 of 40 photos done.',
      '32 of 40 photos done.',
    ])
  })

  it('says when it has finished, with the failures', () => {
    const items = [...batch(3, 3), item(9, 'failed')]
    expect(uploadAnnouncement(countUploads(items), false)).toBe(
      'Finished. 3 of 4 photos identified, 1 failed.',
    )
  })

  it('says when it was stopped', () => {
    expect(uploadAnnouncement(countUploads(batch(2, 6)), true)).toBe('Stopped. 2 of 6 photos done.')
  })
})

describe('orderUploads', () => {
  it('puts running first, then failed, then results newest first, then waiting', () => {
    const items = [
      item(1, 'done', { finished: 1 }),
      item(2, 'done', { finished: 3 }),
      item(3, 'failed', { finished: 2 }),
      item(4, 'uploading'),
      item(5, 'waiting'),
      item(6, 'uploading'),
      item(7, 'waiting'),
    ]
    expect(orderUploads(items).map((each) => each.id)).toEqual([4, 6, 3, 2, 1, 5, 7])
    expect(items[0].id).toBe(1) // the list given is not changed
  })
})
