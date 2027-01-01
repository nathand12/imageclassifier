import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import { createFillScreen } from '../src/fillScreen.js'

const START = { x: 100, y: 80, width: 1280, height: 860 }
const SCREEN = { x: 0, y: 0, width: 1707, height: 1019 }

/** A see-through window on a scaled Windows display: a pixel off, and never "maximized". */
class ScaledWindow extends EventEmitter {
  bounds = START
  full = false
  getBounds = () => this.bounds
  setBounds = (bounds) => {
    this.bounds = { ...bounds, width: bounds.width + (bounds === SCREEN ? 1 : 0) }
  }
  isMaximized = () => false
  isFullScreen = () => this.full
  setFullScreen = (full) => {
    this.full = full
    this.emit(full ? 'enter-full-screen' : 'leave-full-screen')
  }
  maximize = () => assert.fail('Windows cannot maximize this window')
}

function open() {
  const window = new ScaledWindow()
  const told = []
  const fill = createFillScreen(window, {
    imitate: true,
    workArea: () => SCREEN,
    onChange: (filled) => told.push(filled),
  })
  return { window, told, fill }
}

test('the same button fills the screen and brings the old size back, every time', () => {
  const { window, told, fill } = open()
  for (let i = 0; i < 2; i++) {
    fill.toggle()
    assert.equal(fill.isFilled(), true)
    assert.equal(window.bounds.height, SCREEN.height)
    fill.toggle()
    assert.equal(fill.isFilled(), false)
    assert.deepEqual(window.bounds, START)
  }
  assert.deepEqual(told, [true, false, true, false])
})

test('leaving full screen (F11) keeps a filled window filled', () => {
  const { window, told, fill } = open()
  fill.toggle()
  window.setFullScreen(true)
  fill.toggle()
  assert.equal(window.full, false)
  assert.equal(fill.isFilled(), true)
  fill.toggle()
  assert.deepEqual(window.bounds, START)
  assert.deepEqual(told, [true, true, true, false])
})
