import { describe, expect, it } from 'vitest'
import { openRaw } from './rawPhoto'

function raf(name: string, picture: string, length = picture.length): File {
  const head = new Uint8Array(100)
  head.set(new TextEncoder().encode('FUJIFILMCCD-RAW '))
  new DataView(head.buffer).setUint32(84, 100)
  new DataView(head.buffer).setUint32(88, length)
  return new File([head, picture, 'raw data'], name, { lastModified: 5 })
}

describe('openRaw', () => {
  it('takes the picture out of a raw file and keeps its name', async () => {
    const photo = await openRaw(raf('DSCF1.RAF', 'the picture'))
    expect(photo).toMatchObject({ name: 'DSCF1.RAF', type: 'image/jpeg', lastModified: 5 })
    expect(new TextDecoder().decode(await photo.arrayBuffer())).toBe('the picture')
  })

  it('leaves every other file, and a broken one, as it is', async () => {
    const jpeg = new File(['x'], 'a.jpg', { type: 'image/jpeg' })
    const broken = raf('b.raf', 'x', 5000)
    const empty = new File([], 'c.raf')
    expect(await openRaw(jpeg)).toBe(jpeg)
    expect(await openRaw(broken)).toBe(broken)
    expect(await openRaw(empty)).toBe(empty)
  })
})
