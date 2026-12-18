import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'

let userData: string
vi.mock('electron', () => ({
  app: { getPath: () => userData }
}))

const load = () => import('../../src/main/bookPositions')

let dir: string

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aperture-pos-'))
  userData = dir
  vi.resetModules()
})

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('bookPositions', () => {
  it('round trip', async () => {
    const { setPosition, getPosition } = await load()
    setPosition('D:\\B\\x.epub', { cfi: 'epubcfi(/6/4!/4/2)', fraction: 0.25 })
    expect(getPosition('D:\\B\\x.epub')).toMatchObject({ cfi: 'epubcfi(/6/4!/4/2)', fraction: 0.25 })
  })

  it('case-insensitive path', async () => {
    const { setPosition, getPosition } = await load()
    setPosition('D:\\B\\x.epub', { cfi: 'c1', fraction: 0.5 })
    expect(getPosition('d:\\b\\X.EPUB')?.cfi).toBe('c1')
  })

  it('movePosition', async () => {
    const { setPosition, getPosition, movePosition } = await load()
    setPosition('D:\\B\\x.epub', { cfi: 'c1', fraction: 0.5 })
    movePosition('D:\\B\\x.epub', 'E:\\Keep\\x_1.epub')
    expect(getPosition('D:\\B\\x.epub')).toBeNull()
    expect(getPosition('E:\\Keep\\x_1.epub')?.cfi).toBe('c1')
  })

  it('movePosition with nothing stored is a no-op', async () => {
    const { getPosition, movePosition } = await load()
    movePosition('D:\\B\\none.epub', 'E:\\none.epub')
    expect(getPosition('E:\\none.epub')).toBeNull()
  })

  it('survives reload', async () => {
    ;(await load()).setPosition('D:\\B\\x.epub', { cfi: 'c2', fraction: 0.9 })
    vi.resetModules()
    expect((await load()).getPosition('D:\\B\\x.epub')?.cfi).toBe('c2')
  })

  it('corrupt file', async () => {
    fs.writeFileSync(path.join(dir, 'book_positions.json'), '{not json')
    const { getPosition, setPosition } = await load()
    expect(getPosition('D:\\B\\x.epub')).toBeNull()
    setPosition('D:\\B\\x.epub', { cfi: 'c3', fraction: 0.1 })
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'book_positions.json'), 'utf-8'))
    expect(Object.values(raw)[0]).toMatchObject({ cfi: 'c3' })
  })
})
