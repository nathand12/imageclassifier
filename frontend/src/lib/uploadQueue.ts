// The pure parts of the folder upload: what one row of the queue is, how rows are counted,
// ordered and put into words. The hook that runs the queue is hooks/useUploadQueue.ts.

import type { Photo } from '../types/api'

// waiting -> uploading -> done | failed. "failed" means the request failed (network or HTTP).
// A photo the model could not answer for is still "done": it was uploaded (status FAILED).
export type UploadState = 'waiting' | 'uploading' | 'done' | 'failed'

export type UploadItem = {
  id: number // made up by the queue; stable for the life of the row
  key: string // name + size + date, to spot the same file chosen twice
  name: string
  file: File | null // let go once the photo is uploaded
  state: UploadState
  photo: Photo | null // the backend's answer, once done
  error: string | null // the sentence to show, when failed
  finished: number // counts up as rows finish, so the newest result can be listed first; 0 before
}

// Two files with the same name, size and date are taken to be the same photo.
export function fileKey(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`
}

export type UploadResult = {
  text: string // "American Robin", "2 birds", "No bird found", "Model didn't answer"
  kind: 'bird' | 'nobird' | 'unanswered'
  needsReview: boolean // the model was unsure about at least one bird
}

// What the model found on an uploaded photo, in a few words.
export function uploadResult(photo: Photo): UploadResult {
  if (photo.status !== 'CLASSIFIED') {
    return { text: "Model didn't answer", kind: 'unanswered', needsReview: false }
  }
  const birds = photo.detections
  if (birds.length === 0) return { text: 'No bird found', kind: 'nobird', needsReview: false }
  const needsReview = birds.some((bird) => bird.needs_review)
  if (birds.length > 1) return { text: `${birds.length} birds`, kind: 'bird', needsReview }
  const name = birds[0].top[0]?.common_name ?? 'Unknown bird'
  return { text: name, kind: 'bird', needsReview }
}

export type UploadCounts = {
  total: number
  waiting: number
  uploading: number
  identified: number // uploaded and the model answered
  needReview: number // of those, photos with a bird the model was unsure about
  unanswered: number // uploaded, but the model did not answer
  failed: number // not uploaded
  settled: number // done or failed: nothing more happens to these by itself
}

export function countUploads(items: UploadItem[]): UploadCounts {
  const counts: UploadCounts = {
    total: items.length,
    waiting: 0,
    uploading: 0,
    identified: 0,
    needReview: 0,
    unanswered: 0,
    failed: 0,
    settled: 0,
  }
  for (const item of items) {
    if (item.state === 'waiting') counts.waiting++
    else if (item.state === 'uploading') counts.uploading++
    else if (item.state === 'failed') counts.failed++
    else if (item.photo) {
      const result = uploadResult(item.photo)
      if (result.kind === 'unanswered') counts.unanswered++
      else counts.identified++
      if (result.needsReview) counts.needReview++
    }
  }
  counts.settled = counts.identified + counts.unanswered + counts.failed
  return counts
}

// "12 of 40 identified · 3 need review · 1 failed". Parts that are zero are left out.
export function progressLine(counts: UploadCounts): string {
  const parts = [`${counts.identified} of ${counts.total} identified`]
  if (counts.needReview > 0) {
    parts.push(`${counts.needReview} ${counts.needReview === 1 ? 'needs' : 'need'} review`)
  }
  if (counts.unanswered > 0) parts.push(`${counts.unanswered} without an answer`)
  if (counts.failed > 0) parts.push(`${counts.failed} failed`)
  return parts.join(' · ')
}

// What a screen reader hears. It changes only now and then (about five times in a batch)
// and once at the end, never for every photo.
export function uploadAnnouncement(counts: UploadCounts, stopped: boolean): string {
  if (counts.total === 0) return ''
  const photos = counts.total === 1 ? '1 photo' : `${counts.total} photos`
  if (counts.settled === counts.total) {
    const failed = counts.failed > 0 ? `, ${counts.failed} failed` : ''
    return `Finished. ${counts.identified} of ${photos} identified${failed}.`
  }
  if (stopped) return `Stopped. ${counts.settled} of ${photos} done.`
  const step = Math.max(5, Math.ceil(counts.total / 5))
  const reached = Math.floor(counts.settled / step) * step
  return reached === 0 ? `Uploading ${photos}.` : `${reached} of ${photos} done.`
}

const RANK: Record<UploadState, number> = { uploading: 0, failed: 1, done: 2, waiting: 3 }

// The order of the rows: what is happening now, then what needs the user (failed),
// then results with the newest first, then what is still waiting, in the order it was chosen.
export function orderUploads(items: UploadItem[]): UploadItem[] {
  return [...items].sort((a, b) => {
    if (a.state !== b.state) return RANK[a.state] - RANK[b.state]
    if (a.state === 'done') return b.finished - a.finished
    return a.id - b.id
  })
}
