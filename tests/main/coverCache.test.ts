import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'

let userData: string
vi.mock('electron', () => ({ app: { getPath: () => userData } }))

const { coverKey, lookupCover, saveCover } = await import('../../src/main/coverCache')

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aperture-cover-'))
  userData = path.join(dir, 'ud')
})
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }) })

const PNG_1x1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

describe('coverCache', () => {
  it('same file same key', () => {
    expect(coverKey('D:\\B\\x.epub', 10, 1000)).toBe(coverKey('d:\\b\\X.EPUB', 10, 1000))
  })

  it('changed mtime new key', () => {
    // A replaced book under the same name must not show the old cover.
    expect(coverKey('D:\\B\\x.epub', 10, 1000)).not.toBe(coverKey('D:\\B\\x.epub', 10, 2000))
  })

  it('save then lookup returns path', async () => {
    const book = path.join(dir, 'x.epub')
    fs.writeFileSync(book, 'book')
    expect(await lookupCover(book)).toBeNull()
    const saved = await saveCover(book, PNG_1x1)
    expect(fs.existsSync(saved)).toBe(true)
    expect(await lookupCover(book)).toBe(saved)
  })

  it('editing the book invalidates its cover', async () => {
    const book = path.join(dir, 'x.epub')
    fs.writeFileSync(book, 'book')
    await saveCover(book, PNG_1x1)
    fs.writeFileSync(book, 'book v2 longer')
    expect(await lookupCover(book)).toBeNull()
  })

  it('missing book looks up as null', async () => {
    expect(await lookupCover(path.join(dir, 'gone.epub'))).toBeNull()
  })
})
