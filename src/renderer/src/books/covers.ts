import type { FileInfo } from '../context/AppContext'
import { loadFoliate, openBookFile, metaText, type FoliateBook } from './foliate'

export interface CoverDeps {
  lookup(filePath: string): Promise<string | null>
  save(filePath: string, pngBase64: string): Promise<string>
  openFile(filePath: string): Promise<Blob>
  makeBook(file: Blob): Promise<FoliateBook>
  /** Decode an image blob and re-encode it as PNG base64, long edge ≤ 1600. */
  renderBlob(blob: Blob): Promise<string>
  /** A designed title card for books that carry no cover image. */
  renderTitleCard(title: string, author: string): string
}

/** Cached cover path for a book, generating and caching it on a miss.
 * Null when the book can't be opened (DRM, corrupt): the grid shows an
 * empty cell rather than a fake cover. */
export async function generateCover(file: FileInfo, deps: CoverDeps): Promise<string | null> {
  const hit = await deps.lookup(file.full_path)
  if (hit) return hit
  try {
    const book = await deps.makeBook(await deps.openFile(file.full_path))
    const blob = await book.getCover?.()
    const png = blob
      ? await deps.renderBlob(blob)
      : deps.renderTitleCard(metaText(book.metadata?.title) || file.filename, metaText(book.metadata?.author))
    return await deps.save(file.full_path, png)
  } catch (e) {
    console.warn('Cover failed:', file.full_path, e)
    return null
  }
}

const MAX_EDGE = 1600

async function renderBlob(blob: Blob): Promise<string> {
  const bmp = await createImageBitmap(blob)
  const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(bmp.width * scale))
  c.height = Math.max(1, Math.round(bmp.height * scale))
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return c.toDataURL('image/png').split(',')[1]
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = word }
    else line = next
  }
  if (line) lines.push(line)
  return lines
}

export function drawTitleCard(title: string, author: string): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 1000
  c.height = 1500
  const ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, 0, c.height)
  g.addColorStop(0, '#2a0f18')
  g.addColorStop(1, '#0c080d')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.strokeStyle = 'rgba(232,217,184,0.35)'
  ctx.lineWidth = 3
  ctx.strokeRect(60, 60, c.width - 120, c.height - 120)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#e8d9b8'
  ctx.font = "600 92px 'Cormorant Garamond', Georgia, serif"
  const lines = wrap(ctx, title, 760).slice(0, 6)
  let y = 620 - (lines.length - 1) * 55
  for (const l of lines) { ctx.fillText(l, c.width / 2, y); y += 110 }
  if (author) {
    ctx.fillStyle = '#b6b4b0'
    ctx.font = "italic 52px 'Cormorant Garamond', Georgia, serif"
    ctx.fillText(author, c.width / 2, y + 60, 760)
  }
  return c
}

const defaultDeps: CoverDeps = {
  lookup: filePath => window.api.books.lookupCover({ filePath }),
  save: (filePath, pngBase64) => window.api.books.saveCover({ filePath, pngBase64 }),
  openFile: openBookFile,
  makeBook: async file => (await loadFoliate()).makeBook(file as File),
  renderBlob,
  renderTitleCard: (title, author) => drawTitleCard(title, author).toDataURL('image/png').split(',')[1]
}

// One book at a time: opening a book reads it whole into memory, and a
// Downloads folder can hold hundreds of PDFs.
let queue: Promise<unknown> = Promise.resolve()
const pending = new Map<string, Promise<string | null>>()

export function ensureCover(file: FileInfo): Promise<string | null> {
  const key = file.full_path.toLowerCase()
  const existing = pending.get(key)
  if (existing) return existing
  const job = queue.then(() => generateCover(file, defaultDeps))
  queue = job.catch(() => {})
  pending.set(key, job)
  job.finally(() => pending.delete(key))
  return job
}
