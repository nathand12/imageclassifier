import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { PhotoFolders } from '../src/photoFolders.js'

let root, pictures, list
const names = ({ photos }) => photos.map((photo) => photo.name).sort()

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'photo-folders-'))
  pictures = path.join(root, 'pictures')
  list = path.join(root, 'list.json')
  await mkdir(path.join(pictures, 'trip'), { recursive: true })
  await writeFile(path.join(pictures, 'jay.jpg'), 'jay')
  await writeFile(path.join(pictures, 'trip', 'wren.PNG'), 'wren')
  await writeFile(path.join(pictures, 'trip', 'jay again.jpeg'), 'jay')
  await writeFile(path.join(pictures, 'notes.txt'), 'notes')
  await writeFile(path.join(pictures, '._jay.jpg'), 'hidden')
})
afterEach(() => rm(root, { recursive: true }))

test('finds every photo once, by its content', async () => {
  const folders = new PhotoFolders(list)
  await folders.add(pictures)
  await folders.add(pictures) // twice is once
  const steps = []
  const found = await folders.scan((done, total) => steps.push(`${done}/${total}`))
  assert.equal(found.photos.length, 2)
  assert.deepEqual(found.folders, [{ path: pictures, count: 3, missing: false }])
  assert.deepEqual(steps, ['0/3', '1/3', '2/3'])

  const again = []
  await folders.scan((done) => again.push(done))
  assert.deepEqual(again, []) // nothing changed, so nothing is read
})

test('finds a photo that was moved, and says when it is gone', async () => {
  const folders = new PhotoFolders(list)
  await folders.add(pictures)
  const { photos } = await folders.scan()
  const wren = photos.find((photo) => photo.name === 'wren.PNG').sha256
  const moved = path.join(pictures, 'renamed.png')
  await rename(path.join(pictures, 'trip', 'wren.PNG'), moved)
  assert.equal(await folders.find(wren), moved)
  await rm(moved)
  assert.equal(await folders.find(wren), null)
  assert.equal(await folders.find('0'.repeat(64)), null)
})

test('remembers the folders, and what is on a drive that is not there', async () => {
  const first = new PhotoFolders(list)
  await first.add(pictures)
  const jay = (await first.scan()).photos.find((photo) => photo.name.startsWith('jay')).sha256

  const away = path.join(root, 'away')
  await rename(pictures, away)
  const second = new PhotoFolders(list)
  await second.load()
  assert.deepEqual((await second.scan()).folders, [{ path: pictures, count: 0, missing: true }])
  assert.equal(await second.find(jay), null)
  await rename(away, pictures)
  assert.ok(await second.find(jay))

  await second.remove(pictures)
  assert.deepEqual(names(await second.scan()), [])
  assert.equal(await second.find(jay), null)
})

// The parts of a RAF file that matter here: the header, the JPEG in it, and the raw data.
function raf(picture, rawData = 'raw data') {
  const head = Buffer.alloc(100)
  head.write('FUJIFILMCCD-RAW ', 'latin1')
  head.writeUInt32BE(100, 84)
  head.writeUInt32BE(picture.length, 88)
  return Buffer.concat([head, Buffer.from(picture), Buffer.from(rawData)])
}

test('a raw photo counts with the picture in it, however large the file is', async () => {
  await writeFile(path.join(pictures, 'owl.RAF'), raf('owl', Buffer.alloc(21 * 1024 * 1024)))
  await writeFile(path.join(pictures, 'broken.raf'), 'not a raw file')
  const folders = new PhotoFolders(list)
  await folders.add(pictures)
  const found = await folders.scan()
  assert.deepEqual(names(found), ['jay.jpg', 'owl.RAF', 'wren.PNG'])
  const owl = found.photos.find((photo) => photo.name === 'owl.RAF')
  assert.equal(owl.sha256, createHash('sha256').update('owl').digest('hex'))
  assert.equal(owl.size, 3)
  assert.equal(found.skipped, 1)
  assert.equal(await folders.find(owl.sha256), path.join(pictures, 'owl.RAF'))
})

test('RAW + JPEG of one photo is one photo', async () => {
  await writeFile(path.join(pictures, 'JAY.RAF'), raf('jay from the camera'))
  await writeFile(path.join(pictures, 'trip', 'owl.RAF'), raf('owl')) // no JPEG next to it
  const folders = new PhotoFolders(list)
  await folders.add(pictures)
  assert.deepEqual(names(await folders.scan()), ['jay.jpg', 'owl.RAF', 'wren.PNG'])
})

test('counts the photos it cannot read', async () => {
  await writeFile(path.join(pictures, 'phone.HEIC'), 'x')
  await writeFile(path.join(pictures, 'canon.CR3'), 'x')
  const folders = new PhotoFolders(list)
  await folders.add(pictures)
  const found = await folders.scan()
  assert.equal(found.skipped, 2)
  assert.equal(found.folders[0].count, 3)
})
