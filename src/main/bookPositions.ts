import fs from 'fs'
import path from 'path'
import { app } from 'electron'

/** Where the reader was in a book. `cfi` is foliate's location string (an
 * EPUB CFI, or the equivalent for other formats); `fraction` is 0–1. */
export interface BookPosition { cfi: string; fraction: number; updated: number }

// A separate file rather than config: it grows with every book opened, and
// the config is rewritten on every Preferences save.
const storePath = (): string => path.join(app.getPath('userData'), 'book_positions.json')

// Windows paths are case-insensitive; keying on the lowercased path stops a
// book reopened via a differently-cased path from losing its place.
const keyOf = (filePath: string): string => path.resolve(filePath).toLowerCase()

let cache: Record<string, BookPosition> | null = null

function read(): Record<string, BookPosition> {
  if (cache) return cache
  try {
    const raw = JSON.parse(fs.readFileSync(storePath(), 'utf-8'))
    cache = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  } catch {
    // Missing or corrupt: start empty. The next write replaces the bad file.
    cache = {}
  }
  return cache!
}

function write(): void {
  const p = storePath()
  fs.mkdirSync(path.dirname(p), { recursive: true })
  const tmp = `${p}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(cache), 'utf-8')
  fs.renameSync(tmp, p)
}

export function getPosition(filePath: string): BookPosition | null {
  return read()[keyOf(filePath)] ?? null
}

export function setPosition(filePath: string, pos: { cfi: string; fraction: number }): void {
  read()[keyOf(filePath)] = { cfi: pos.cfi, fraction: pos.fraction, updated: Date.now() }
  write()
}

/** Carry a book's position to its new path after keep/reject/trash/undo. */
export function movePosition(from: string, to: string): void {
  const store = read()
  const entry = store[keyOf(from)]
  if (!entry) return
  delete store[keyOf(from)]
  store[keyOf(to)] = entry
  write()
}
