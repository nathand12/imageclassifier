import { describe, expect, it } from 'vitest'
import { checkPhotoFile, photoTypeOf } from './checkPhotoFile'
import { filesFromDrop, skippedLine, sortPhotoFiles, walkEntries } from './collectPhotoFiles'

const file = (name: string, type = 'image/jpeg') => new File(['x'], name, { type })

// Stand-ins for the browser's file system entries (jsdom has none).
function fileEntry(path: string, type = 'image/jpeg', broken = false): FileSystemEntry {
  const name = path.split('/').pop() ?? path
  const entry = {
    isFile: true,
    isDirectory: false,
    name,
    fullPath: path,
    file: (done: (file: File) => void, failed: (error: unknown) => void) =>
      broken ? failed(new Error('unreadable')) : done(file(name, type)),
  }
  return entry as unknown as FileSystemEntry
}

// `pieceSize` copies Chrome, which hands a folder out a piece at a time.
function folderEntry(path: string, children: FileSystemEntry[], pieceSize = 2): FileSystemEntry {
  const entry = {
    isFile: false,
    isDirectory: true,
    name: path.split('/').pop() ?? path,
    fullPath: path,
    createReader: () => {
      let given = 0
      return {
        readEntries: (done: (entries: FileSystemEntry[]) => void) => {
          const piece = children.slice(given, given + pieceSize)
          given += piece.length
          done(piece)
        },
      }
    },
  }
  return entry as unknown as FileSystemEntry
}

const item = (entry: FileSystemEntry | null) => ({ kind: 'file', webkitGetAsEntry: () => entry })

describe('photoTypeOf and checkPhotoFile', () => {
  it('uses the end of the name only when the type is empty', () => {
    expect(photoTypeOf(file('a.JPG', ''))).toBe('image/jpeg')
    expect(photoTypeOf(file('a.jpeg', ''))).toBe('image/jpeg')
    expect(photoTypeOf(file('a.png', ''))).toBe('image/png')
    expect(photoTypeOf(file('notes.txt', ''))).toBe('')
    expect(photoTypeOf(file('a.jpg', 'image/gif'))).toBe('image/gif')
    expect(checkPhotoFile(file('a.jpg', ''))).toBeNull()
    expect(checkPhotoFile(file('jpg', ''))).toBeNull() // odd, but the backend checks the bytes
    expect(checkPhotoFile(file('a', ''))).toBe(
      'Only JPEG, PNG and Fujifilm raw (.RAF) photos can be identified.',
    )
  })
})

describe('sortPhotoFiles', () => {
  it('keeps JPEG and PNG up to 20 MB and counts the rest', () => {
    const big = file('big.jpg')
    Object.defineProperty(big, 'size', { value: 21 * 1024 * 1024 })
    const sorted = sortPhotoFiles([
      file('a.jpg'),
      file('notes.txt', 'text/plain'),
      file('b.png', 'image/png'),
      big,
      file('.DS_Store', ''),
    ])
    expect(sorted.photos.map((photo) => photo.name)).toEqual(['a.jpg', 'b.png'])
    expect(sorted.skipped).toBe(3)
  })

  it("leaves out the app's own small versions when the photos themselves are there", () => {
    const photo = '0a1b2c3d-1111-2222-3333-444455556666.jpg'
    const small = 'ffffffff-1111-2222-3333-444455556666-thumb.jpg'
    const names = (files: File[]) => sortPhotoFiles(files).photos.map((each) => each.name)
    const all = [file(photo), file(small), file('robin-thumb.jpg')]
    expect(names(all)).toEqual([photo, 'robin-thumb.jpg']) // the last is the user's own name
    expect(sortPhotoFiles(all)).toMatchObject({ copies: 1, skipped: 0 })
    expect(names([file(small)])).toEqual([small]) // the only version there is
  })

  it('gives a file without a type the type of its name, and keeps its date', () => {
    const bare = new File(['xyz'], 'robin.JPG', { type: '', lastModified: 1234 })
    const [photo] = sortPhotoFiles([bare]).photos
    expect(photo.type).toBe('image/jpeg')
    expect(photo.name).toBe('robin.JPG')
    expect(photo.size).toBe(3)
    expect(photo.lastModified).toBe(1234)
  })
})

describe('skippedLine', () => {
  const line = (skipped: number, copies = 0) => skippedLine({ skipped, copies })

  it('names the small copies', () => {
    expect(line(0, 1)).toBe('1 small copy skipped')
    expect(line(1, 87)).toBe(
      '1 file skipped: not JPEG, PNG or RAF, or over 20 MB. 87 small copies skipped',
    )
  })

  it('writes one short line', () => {
    expect(line(0)).toBe('')
    expect(line(1)).toBe('1 file skipped: not JPEG, PNG or RAF, or over 20 MB')
    expect(line(3)).toBe('3 files skipped: not JPEG, PNG or RAF, or over 20 MB')
  })
})

describe('walkEntries', () => {
  it('goes into folders inside folders and asks each folder until it is empty', async () => {
    const trip = folderEntry('/trip', [
      fileEntry('/trip/b.jpg'),
      fileEntry('/trip/a.jpg'),
      folderEntry('/trip/day2', [
        fileEntry('/trip/day2/e.jpg'),
        fileEntry('/trip/day2/d.jpg'),
        fileEntry('/trip/day2/c.jpg'), // in the second piece
        folderEntry('/trip/day2/empty', []),
      ]),
      fileEntry('/trip/notes.txt', 'text/plain'),
      fileEntry('/trip/z.jpg'), // in the third piece
    ])
    const files = await walkEntries([trip])
    expect(files.map((each) => each.name)).toEqual([
      'a.jpg',
      'b.jpg',
      'c.jpg',
      'd.jpg',
      'e.jpg',
      'notes.txt',
      'z.jpg',
    ])
  })

  it('sorts numbered files the way a person counts', async () => {
    const files = await walkEntries([
      fileEntry('/IMG_10.jpg'),
      fileEntry('/IMG_9.jpg'),
      fileEntry('/IMG_100.jpg'),
    ])
    expect(files.map((each) => each.name)).toEqual(['IMG_9.jpg', 'IMG_10.jpg', 'IMG_100.jpg'])
  })

  it('leaves out a file that cannot be read', async () => {
    const files = await walkEntries([fileEntry('/a.jpg'), fileEntry('/b.jpg', 'image/jpeg', true)])
    expect(files.map((each) => each.name)).toEqual(['a.jpg'])
  })
})

describe('filesFromDrop', () => {
  it('walks a dropped folder', async () => {
    const drop = {
      files: [file('trip')], // browsers list the folder itself here; it is not used
      items: [item(folderEntry('/trip', [fileEntry('/trip/a.jpg')])), item(fileEntry('/b.jpg'))],
    }
    const dropped = await filesFromDrop(drop as unknown as DataTransfer)
    expect(dropped.folder).toBe(true)
    expect(dropped.files.map((each) => each.name)).toEqual(['b.jpg', 'a.jpg'])
  })

  it('says when only files were dropped', async () => {
    const drop = { files: [], items: [item(fileEntry('/a.jpg')), item(fileEntry('/b.jpg'))] }
    const dropped = await filesFromDrop(drop as unknown as DataTransfer)
    expect(dropped.folder).toBe(false)
    expect(dropped.files).toHaveLength(2)
  })

  it('falls back to the plain file list when the browser has no entries', async () => {
    const plain = [file('a.jpg'), file('b.jpg')]
    const without = { files: plain, items: [{ kind: 'file' }, { kind: 'file' }] }
    expect(await filesFromDrop(without as unknown as DataTransfer)).toEqual({
      files: plain,
      folder: false,
    })
    const nulls = { files: plain, items: [item(null)] }
    expect((await filesFromDrop(nulls as unknown as DataTransfer)).files).toEqual(plain)
    expect((await filesFromDrop({ files: plain } as unknown as DataTransfer)).files).toEqual(plain)
  })
})
