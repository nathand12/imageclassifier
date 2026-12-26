import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RecentBird } from '../types/view'
import { SideTabs } from './SideTabs'

// Newest first, and named so that the newest comes LAST in the alphabet:
// b1 is "Bird 99", b2 is "Bird 98" and so on.
const birds = (count: number): RecentBird[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `b${i + 1}`,
    name: `Bird ${99 - i}`,
    pop: '#111111',
  }))

function show(openId: string | null, recent = birds(8)) {
  render(
    <MemoryRouter>
      <SideTabs recent={recent} openId={openId} onClear={() => {}} openPop="#B5501A" />
    </MemoryRouter>,
  )
}

const idOf = (link: HTMLElement) => link.getAttribute('href')?.replace('/birds/', '')
const isStacked = (link: HTMLElement) => link.closest('li')?.hasAttribute('data-stacked')
const fullIds = () =>
  screen
    .getAllByRole('link')
    .filter((link) => !isStacked(link))
    .map(idOf)
const stackedIds = () => screen.getAllByRole('link').filter(isStacked).map(idOf)

// (jsdom has no layout and no ResizeObserver, so without the stub below 7 tabs are full.)

// Pretends the list is `height` px tall.
function stubHeight(height: number) {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private report: ResizeObserverCallback
      constructor(report: ResizeObserverCallback) {
        this.report = report
      }
      observe() {
        this.report(
          [{ contentRect: { height } } as ResizeObserverEntry],
          this as unknown as ResizeObserver,
        )
      }
      disconnect() {}
    },
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('SideTabs', () => {
  it('gives the 7 newest birds full tabs and stacks the rest, each group by name', () => {
    show(null, birds(12))
    expect(screen.getAllByRole('link')).toHaveLength(12)
    expect(fullIds()).toEqual(['b7', 'b6', 'b5', 'b4', 'b3', 'b2', 'b1'])
    expect(stackedIds()).toEqual(['b12', 'b11', 'b10', 'b9', 'b8'])
  })

  it('makes each bird in the stack a link to its page, with its full name', () => {
    show(null, birds(12))
    const link = screen.getByRole('link', { name: 'Bird 88' })
    expect(link).toHaveAttribute('href', '/birds/b12')
    expect(link).toHaveTextContent('Bird 88') // the label that pops out
  })

  it('shows at most 30 birds', () => {
    show(null, birds(40))
    expect(screen.getAllByRole('link')).toHaveLength(30)
    expect(screen.queryByRole('link', { name: 'Bird 69' })).not.toBeInTheDocument() // b31
  })

  it('has no stack when every bird fits', () => {
    show(null, birds(7))
    expect(screen.getAllByRole('link')).toHaveLength(7)
    expect(stackedIds()).toEqual([])
  })

  it('fits the full tabs to the measured height', () => {
    stubHeight(520) // room for 3 full tabs and a stack below them
    show(null, birds(12))
    expect(fullIds()).toEqual(['b3', 'b2', 'b1'])
    expect(stackedIds()).toHaveLength(9)
  })

  it('marks the open bird with aria-current', () => {
    show('b2')
    expect(screen.getByRole('link', { name: 'Bird 98' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Bird 99' })).not.toHaveAttribute('aria-current')
  })

  it('gives an open bird a full tab even when it is an old one', () => {
    show('b11', birds(12))
    expect(fullIds()).toEqual(['b11', 'b6', 'b5', 'b4', 'b3', 'b2', 'b1'])
    expect(stackedIds()).toEqual(['b12', 'b10', 'b9', 'b8', 'b7'])
  })

  it('has no sort control', () => {
    show(null)
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })
})
