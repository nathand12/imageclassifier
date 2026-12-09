// Chooses which birds get side tabs and in what order. Pure functions with tests.

import type { RecentBird } from '../types/view'

export const MAX_TABS = 30

// The birds that get a tab, newest first: the open bird, then the ones opened most recently.
export function pickTabs(recent: RecentBird[], openId: string | null): RecentBird[] {
  const open = openId ? recent.find((bird) => bird.id === openId) : undefined
  const rest = open ? recent.filter((bird) => bird !== open) : recent
  return (open ? [open, ...rest] : rest).slice(0, MAX_TABS)
}

const byName = (a: RecentBird, b: RecentBird) => a.name.localeCompare(b.name)

// The order on screen. The `full` newest birds are the full tabs and the older ones go in
// the stack; each group is in alphabetical order, so a tab keeps its place while it stays
// in its group.
export function arrangeTabs(newestFirst: RecentBird[], full: number): RecentBird[] {
  return [...newestFirst.slice(0, full).sort(byName), ...newestFirst.slice(full).sort(byName)]
}
