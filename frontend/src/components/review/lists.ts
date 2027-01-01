import type { ReviewList } from '../../types/api'

// The tabs of the review page, in order.
export const LIST_NAMES: Record<ReviewList, string> = {
  to_review: 'To review',
  reviewed: 'Reviewed',
  wrong_guess: 'No',
  not_sure: 'Not sure',
  discarded: 'Discarded',
  automatic: 'Named by the app',
}
export const LISTS = Object.keys(LIST_NAMES) as ReviewList[]

// From the address, where anything can stand.
export const listOf = (text: string | null): ReviewList =>
  LISTS.find((list) => list === text) ?? 'to_review'
