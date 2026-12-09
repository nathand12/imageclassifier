import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { HowToUse } from './HowToUse'

describe('HowToUse', () => {
  it('shows four numbered cards with the four sentences', () => {
    render(<HowToUse />)
    expect(screen.getByRole('heading', { level: 1, name: 'How to use' })).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(4)
    expect(
      screen.getByText('Upload a photo. Every bird in it gets a box and a name.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText("No camera? Press + on a bird's page every time you see one."),
    ).toBeInTheDocument()
  })
})
