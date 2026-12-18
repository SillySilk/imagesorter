import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { RecursiveScanner } from '../../src/main/scanner'

let dir: string

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aperture-scan-'))
  for (const f of ['a.jpg', 'b.epub', 'c.PDF', 'd.mobi', 'e.txt']) fs.writeFileSync(path.join(dir, f), 'x')
})

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true })
})

const types = (files: { filename: string; type: string }[]) =>
  Object.fromEntries(files.map(f => [f.filename, f.type]))

describe('RecursiveScanner — books', () => {
  it("classifies book extensions as 'book'", () => {
    expect(types(RecursiveScanner.scan(dir, false, []))).toEqual({
      'a.jpg': 'image', 'b.epub': 'book', 'c.PDF': 'book', 'd.mobi': 'book'
    })
  })

  it('books pass a file_types filter that lists only images', () => {
    // Saved configs list only image extensions; books must not vanish because of it.
    const names = RecursiveScanner.scan(dir, false, ['jpg']).map(f => f.filename).sort()
    expect(names).toEqual(['a.jpg', 'b.epub', 'c.PDF', 'd.mobi'])
  })

  it('includeBooks=false hides books', () => {
    const names = RecursiveScanner.scan(dir, false, ['jpg'], false).map(f => f.filename)
    expect(names).toEqual(['a.jpg'])
  })

  it('includeBooks=false hides books in recursive scans too', () => {
    fs.mkdirSync(path.join(dir, 'sub'))
    fs.writeFileSync(path.join(dir, 'sub', 'f.epub'), 'x')
    const names = RecursiveScanner.scan(dir, true, [], false).map(f => f.filename)
    expect(names).toEqual(['a.jpg'])
  })
})

describe('RecursiveScanner — alwaysInclude', () => {
  it('keeps a directly-opened book even when books are hidden', () => {
    const opened = path.join(dir, 'b.epub')
    const names = RecursiveScanner.scan(dir, false, ['jpg'], false, opened.toUpperCase()).map(f => f.filename).sort()
    expect(names).toEqual(['a.jpg', 'b.epub'])
  })
})
