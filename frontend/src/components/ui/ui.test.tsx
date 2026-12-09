import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { BadgeButton } from './BadgeButton'
import { CounterPill } from './CounterPill'
import { HeaderStrip } from './HeaderStrip'
import { PageMessage } from './PageMessage'
import { PillButton } from './PillButton'

describe('building blocks', () => {
  it('PillButton is a toggle with aria-pressed', async () => {
    const onClick = vi.fn()
    render(
      <PillButton selected onClick={onClick}>
        All
      </PillButton>,
    )
    const button = screen.getByRole('button', { name: 'All' })
    expect(button).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(button)
    expect(onClick).toHaveBeenCalled()
  })

  it('BadgeButton is disabled and busy while a request runs', () => {
    render(<BadgeButton busy>IDENTIFYING…</BadgeButton>)
    expect(screen.getByRole('button')).toBeDisabled()
    expect(screen.getByRole('button')).toHaveAttribute('aria-busy', 'true')
  })

  it('CounterPill calls plus and minus, and can disable minus', async () => {
    const onMinus = vi.fn()
    const onPlus = vi.fn()
    render(<CounterPill text="seen 3×" onMinus={onMinus} onPlus={onPlus} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add one sighting' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove one sighting' }))
    expect(onPlus).toHaveBeenCalledTimes(1)
    expect(onMinus).toHaveBeenCalledTimes(1)
  })

  it('CounterPill disables minus', () => {
    render(<CounterPill text="not yet" onMinus={() => {}} onPlus={() => {}} minusDisabled />)
    expect(screen.getByRole('button', { name: 'Remove one sighting' })).toBeDisabled()
  })

  it('HeaderStrip holds the h1 and sets the tab title', () => {
    render(<HeaderStrip title="FIELD NOTES · AMERICAN ROBIN" />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'FIELD NOTES · AMERICAN ROBIN',
    )
    expect(document.title).toBe('FIELD NOTES · AMERICAN ROBIN · Bird Classifier')
  })

  it('PageMessage offers a link and a button', async () => {
    const retry = vi.fn()
    render(
      <MemoryRouter>
        <PageMessage
          title="This page didn't load."
          link={{ to: '/', label: 'Back' }}
          action={{ label: 'Try again', onClick: retry }}
        />
      </MemoryRouter>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/')
  })
})
