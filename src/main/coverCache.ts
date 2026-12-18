import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { app } from 'electron'

// Book covers rendered once by the renderer (foliate) and kept as PNGs, so a
// folder of books shows its covers instantly the next time it is opened.

const coverDir = (): string => path.join(app.getPath('userData'), 'covers')

/** Path + size + mtime: replacing a book under the same name gets a new cover. */
export function coverKey(filePath: string, size: number, mtimeMs: number): string {
  return crypto.createHash('sha1')
    .update(`${path.resolve(filePath).toLowerCase()}|${size}|${Math.floor(mtimeMs)}`)
    .digest('hex')
}

async function keyFor(filePath: string): Promise<string | null> {
  try {
    const st = await fs.promises.stat(filePath)
    return coverKey(filePath, st.size, st.mtimeMs)
  } catch {
    return null
  }
}

export async function lookupCover(filePath: string): Promise<string | null> {
  const key = await keyFor(filePath)
  if (!key) return null
  const p = path.join(coverDir(), `${key}.png`)
  return fs.existsSync(p) ? p : null
}

export async function saveCover(filePath: string, pngBase64: string): Promise<string> {
  const key = await keyFor(filePath)
  if (!key) throw new Error('Book not found')
  await fs.promises.mkdir(coverDir(), { recursive: true })
  const p = path.join(coverDir(), `${key}.png`)
  await fs.promises.writeFile(p, Buffer.from(pngBase64, 'base64'))
  return p
}
