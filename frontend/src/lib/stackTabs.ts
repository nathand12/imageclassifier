// Works out where each side tab goes (wide screens). As many full tabs as fit, and the rest
// in a stack at the bottom: thin slivers that overlap like the tabs of folders in a drawer.
// A pure function with tests. The sizes here must match SideTabs.module.css.

export const TAB_HEIGHT = 130
export const TAB_GAP = 6
export const SLIVER_HEIGHT = 28 // a whole sliver; only the top `step` px shows, except on the last
export const STACK_GAP = 10 // between the last full tab and the stack
export const STEP_MAX = 12 // most of each sliver that shows
export const STEP_COMFORT = 8 // below this, give up a full tab instead (down to MIN_FULL)
export const STEP_MIN = 6 // below this, give up full tabs below MIN_FULL as well
export const MIN_FULL = 3
export const FALLBACK_FULL = 7 // when the height is not known (no ResizeObserver, tests)

export type TabLayout = {
  full: number // how many tabs are full size; the rest are slivers
  step: number // px of each sliver that shows
  offsets: number[] // top of every tab in px, full tabs first
}

function place(count: number, full: number, step: number): TabLayout {
  const stackTop = full * (TAB_HEIGHT + TAB_GAP) - TAB_GAP + STACK_GAP
  const offsets = Array.from({ length: count }, (_, i) =>
    i < full ? i * (TAB_HEIGHT + TAB_GAP) : stackTop + (i - full) * step,
  )
  return { full, step, offsets }
}

// The step that makes `slivers` slivers fill what is left under `full` full tabs.
function stepFor(slivers: number, full: number, height: number): number {
  const room = height - (full * (TAB_HEIGHT + TAB_GAP) - TAB_GAP) - STACK_GAP - SLIVER_HEIGHT
  if (room < 0) return -1
  if (slivers === 1) return STEP_MAX
  return Math.min(STEP_MAX, room / (slivers - 1))
}

// `height` is the room for tabs in px, or null when it could not be measured.
export function stackTabs(count: number, height: number | null): TabLayout {
  if (height === null) return place(count, Math.min(count, FALLBACK_FULL), STEP_MAX)

  const fit = Math.max(1, Math.floor((height + TAB_GAP) / (TAB_HEIGHT + TAB_GAP)))
  if (count <= fit) return place(count, count, STEP_MAX)

  // Too many: try the most full tabs first and take the first number that leaves the
  // slivers enough room. The first tab (the open bird) is always full.
  for (let full = Math.min(fit, count - 1); full >= 1; full--) {
    const step = stepFor(count - full, full, height)
    if (step >= (full > MIN_FULL ? STEP_COMFORT : STEP_MIN)) return place(count, full, step)
  }
  // A very short window: one full tab, and the slivers squeeze into whatever is left.
  return place(count, 1, Math.max(2, stepFor(count - 1, 1, height)))
}
