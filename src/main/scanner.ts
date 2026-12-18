import fs from 'fs'
import path from 'path'

export interface FileInfo {
  filename: string
  relative_path: string
  full_path: string
  type: 'image' | 'video' | 'book'
}

const IMAGE_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.bmp', '.webp', '.svg',
  '.psd', '.psb', '.heic', '.tiff', '.tif', '.gif', '.avif',
  '.cr2', '.nef', '.arw', '.dng', '.raw'
])

const VIDEO_EXTS = new Set(['.mp4', '.mov', '.mkv', '.webm', '.avi'])

export interface ScanOptions {
  dir: string
  recursive: boolean
  fileTypes: string[]
  /** config.options.show_books */
  includeBooks?: boolean
  /** A file the user opened directly; always listed. */
  alwaysInclude?: string
}

export const BOOK_EXTS = new Set(['.epub', '.pdf', '.mobi', '.azw3', '.fb2', '.fbz', '.cbz'])

function getFileType(filename: string): FileInfo['type'] | null {
  const ext = path.extname(filename).toLowerCase()
  if (IMAGE_EXTS.has(ext)) return 'image'
  if (VIDEO_EXTS.has(ext)) return 'video'
  if (BOOK_EXTS.has(ext)) return 'book'
  return null
}

function filterByTypes(filename: string, fileTypes: string[], includeBooks: boolean): boolean {
  const type = getFileType(filename)
  // Books are governed by the show_books setting, never by file_types: saved
  // configs list only image extensions and would otherwise hide every book.
  if (type === 'book') return includeBooks
  if (!fileTypes || fileTypes.length === 0) return type !== null
  const ext = path.extname(filename).toLowerCase().replace('.', '')
  // Always allow video types through regardless of file_types filter
  if (type === 'video') return true
  return fileTypes.includes(ext)
}

export class RecursiveScanner {
  /**
   * `alwaysInclude` is a file the user opened directly (File → Open, Open
   * with). It is listed even when its type would otherwise be filtered out,
   * so a book still opens with "Show books & PDFs in folders" switched off.
   */
  static scan(rootDir: string, recursive: boolean, fileTypes: string[] = [], includeBooks = true, alwaysInclude?: string): FileInfo[] {
    const forced = alwaysInclude ? path.resolve(alwaysInclude).toLowerCase() : null
    const keep = (fullPath: string, name: string) =>
      (forced !== null && path.resolve(fullPath).toLowerCase() === forced) || filterByTypes(name, fileTypes, includeBooks)
    if (recursive) return RecursiveScanner.scanRecursive(rootDir, keep)
    return RecursiveScanner.scanFlat(rootDir, keep)
  }

  private static scanFlat(rootDir: string, keep: (fullPath: string, name: string) => boolean): FileInfo[] {
    const results: FileInfo[] = []
    try {
      for (const filename of fs.readdirSync(rootDir)) {
        const fullPath = path.join(rootDir, filename)
        if (!fs.statSync(fullPath).isFile()) continue
        const type = getFileType(filename)
        if (!type) continue
        if (!keep(fullPath, filename)) continue
        results.push({ filename, relative_path: '', full_path: fullPath, type })
      }
    } catch (e) {
      console.error(`Error scanning directory ${rootDir}:`, e)
    }
    return results
  }

  private static scanRecursive(rootDir: string, keep: (fullPath: string, name: string) => boolean): FileInfo[] {
    const results: FileInfo[] = []
    const walk = (dir: string) => {
      let entries: string[]
      try { entries = fs.readdirSync(dir) } catch { return }
      for (const entry of entries) {
        const fullPath = path.join(dir, entry)
        let stat: fs.Stats
        try { stat = fs.statSync(fullPath) } catch { continue }
        if (stat.isSymbolicLink()) continue
        if (stat.isDirectory()) { walk(fullPath); continue }
        const type = getFileType(entry)
        if (!type) continue
        if (!keep(fullPath, entry)) continue
        const relPath = path.relative(rootDir, dir)
        results.push({
          filename: entry,
          relative_path: relPath === '.' ? '' : relPath,
          full_path: fullPath,
          type
        })
      }
    }
    walk(rootDir)
    return results
  }
}
