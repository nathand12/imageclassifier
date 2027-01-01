import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ZoomViewer } from './ZoomViewer'

const WINDOW = { width: 1200, height: 800 }

function open(
  size: { width: number; height: number },
  start?: { x1: number; y1: number; x2: number; y2: number },
) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, WINDOW.width, WINDOW.height),
  )
  render(
    <ZoomViewer
      label="Photo"
      title="Photo"
      src="/p.jpg"
      alt="Bird"
      size={size}
      start={start}
      onClose={() => {}}
    />,
  )
  const picture = screen.getByRole('img', { name: 'Bird' })
  // Screen pixels per pixel of the picture.
  return { picture, scale: () => parseFloat(picture.parentElement!.style.width) / size.width }
}
const zoomIn = () => screen.getByRole('button', { name: 'Zoom in' })

afterEach(() => vi.restoreAllMocks())

describe('ZoomViewer', () => {
  it.each([
    ['huge', { width: 12000, height: 8000 }],
    ['ordinary', { width: 6240, height: 4160 }],
    ['small', { width: 300, height: 200 }],
  ])('zooms a %s photo in until single pixels are large squares', async (_name, size) => {
    const user = userEvent.setup()
    const { picture, scale } = open(size)
    expect(picture.style.imageRendering).toBe('')
    let presses = 0
    while (!zoomIn().hasAttribute('disabled') && presses < 20) {
      await user.click(zoomIn())
      presses++
    }
    expect(scale()).toBeCloseTo(32)
    expect(presses).toBeLessThanOrEqual(9)
    expect(picture.style.imageRendering).toBe('pixelated')
    await user.keyboard('0')
    expect(scale()).toBeCloseTo(WINDOW.width / size.width)
  })

  it('the wheel and the + key go all the way in too', async () => {
    const user = userEvent.setup()
    const { picture, scale } = open({ width: 6240, height: 4160 })
    for (let i = 0; i < 20; i++) fireEvent.wheel(picture, { deltaY: -100 })
    expect(scale()).toBeCloseTo(32)
    await user.keyboard('0')
    await user.keyboard('++++++++')
    expect(scale()).toBeCloseTo(32)
  })

  it('starts at a tiny bird without going to its pixels', () => {
    const { scale } = open({ width: 6240, height: 4160 }, { x1: 100, y1: 100, x2: 110, y2: 110 })
    expect(scale()).toBeCloseTo(2)
  })
})
