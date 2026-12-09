import { describe, expect, it } from 'vitest'
import { SLIVER_HEIGHT, STEP_MIN, TAB_GAP, TAB_HEIGHT, stackTabs } from './stackTabs'

// The bottom edge of the last tab.
function bottom(count: number, height: number): number {
  const { full, offsets } = stackTabs(count, height)
  return offsets[count - 1] + (full === count ? TAB_HEIGHT : SLIVER_HEIGHT)
}

describe('stackTabs', () => {
  it('shows 7 full tabs and stacks the rest when the height is unknown', () => {
    expect(stackTabs(5, null).full).toBe(5)
    const layout = stackTabs(12, null)
    expect(layout.full).toBe(7)
    expect(layout.offsets).toHaveLength(12)
  })

  it('makes every tab full when they all fit', () => {
    const layout = stackTabs(5, 740)
    expect(layout.full).toBe(5)
    expect(layout.offsets).toEqual([0, 1, 2, 3, 4].map((i) => i * (TAB_HEIGHT + TAB_GAP)))
  })

  it('gives up full tabs to leave room for the stack', () => {
    // 740 px: five full tabs fit, with room below for only a few slivers.
    expect(stackTabs(6, 740).full).toBe(5)
    expect(stackTabs(20, 740).full).toBe(4)
    expect(stackTabs(31, 740).full).toBe(3)
  })

  it('keeps the slivers in order below the full tabs', () => {
    const { full, step, offsets } = stackTabs(20, 740)
    expect(offsets[full]).toBeGreaterThan(offsets[full - 1] + TAB_HEIGHT)
    expect(offsets[full + 1] - offsets[full]).toBeCloseTo(step)
    expect(step).toBeGreaterThanOrEqual(8)
    expect(step).toBeLessThanOrEqual(12)
  })

  it('always fits the height, down to a short window', () => {
    for (const height of [380, 440, 520, 600, 740, 900, 1200]) {
      for (let count = 1; count <= 31; count++) {
        expect(bottom(count, height)).toBeLessThanOrEqual(height + 0.001)
      }
    }
  })

  it('drops below 3 full tabs before the slivers get too thin to point at', () => {
    const layout = stackTabs(31, 520) // a 1280 x 680 window
    expect(layout.full).toBe(2)
    expect(layout.step).toBeGreaterThanOrEqual(STEP_MIN)
  })

  it('always keeps the first tab full', () => {
    expect(stackTabs(31, 200).full).toBe(1)
    expect(stackTabs(31, 0).full).toBe(1)
  })
})
