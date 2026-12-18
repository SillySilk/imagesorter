import { describe, it, expect, vi } from 'vitest'
import { generateCover, createCoverQueue, type CoverDeps } from '../../src/renderer/src/books/covers'

const file = { filename: 'n.epub', relative_path: '', full_path: 'D:\\lib\\n.epub', type: 'book' as const }

function deps(over: Partial<CoverDeps> = {}): CoverDeps {
  return {
    lookup: vi.fn().mockResolvedValue(null),
    save: vi.fn().mockResolvedValue('C:\\ud\\covers\\k.png'),
    openFile: vi.fn().mockResolvedValue(new Blob(['x'])),
    makeBook: vi.fn().mockResolvedValue({ sections: [], metadata: { title: 'Alice', author: 'Carroll' }, getCover: () => new Blob(['img']) }),
    renderBlob: vi.fn().mockResolvedValue('BASE64IMG'),
    renderTitleCard: vi.fn().mockReturnValue('BASE64CARD'),
    ...over
  }
}

describe('generateCover', () => {
  it('cover cache hit skips regeneration', async () => {
    const d = deps({ lookup: vi.fn().mockResolvedValue('C:\\ud\\covers\\hit.png') })
    expect(await generateCover(file, d)).toBe('C:\\ud\\covers\\hit.png')
    expect(d.openFile).not.toHaveBeenCalled()
  })

  it('saves the book’s own cover', async () => {
    const d = deps()
    expect(await generateCover(file, d)).toBe('C:\\ud\\covers\\k.png')
    expect(d.save).toHaveBeenCalledWith(file.full_path, 'BASE64IMG')
  })

  it('generateCover falls back to title card when getCover returns null', async () => {
    const d = deps({ makeBook: vi.fn().mockResolvedValue({ sections: [], metadata: { title: 'Alice', author: 'Carroll' }, getCover: () => null }) })
    await generateCover(file, d)
    expect(d.renderTitleCard).toHaveBeenCalledWith('Alice', 'Carroll')
    expect(d.save).toHaveBeenCalledWith(file.full_path, 'BASE64CARD')
  })

  it('returns null and does not save when the book fails to open', async () => {
    const d = deps({ makeBook: vi.fn().mockRejectedValue(new Error('DRM')) })
    expect(await generateCover(file, d)).toBeNull()
    expect(d.save).not.toHaveBeenCalled()
  })
})

describe('cover resources', () => {
  // A PDF.js document owns a Web Worker. Without destroy() a folder of 300
  // PDFs left 300 workers alive.
  it('destroys the book after rendering its cover', async () => {
    const destroy = vi.fn()
    const d = deps({ makeBook: vi.fn().mockResolvedValue({ sections: [], metadata: {}, getCover: () => new Blob(['i']), destroy }) })
    await generateCover(file, d)
    expect(destroy).toHaveBeenCalledTimes(1)
  })

  it('destroys the book when rendering fails', async () => {
    const destroy = vi.fn()
    const d = deps({
      makeBook: vi.fn().mockResolvedValue({ sections: [], metadata: {}, getCover: () => new Blob(['i']), destroy }),
      renderBlob: vi.fn().mockRejectedValue(new Error('bad image'))
    })
    expect(await generateCover(file, d)).toBeNull()
    expect(destroy).toHaveBeenCalledTimes(1)
  })
})

describe('cover queue', () => {
  const f = (n: string) => ({ ...file, filename: n, full_path: `D:\\lib\\${n}` })

  it('the file on screen jumps the queue', async () => {
    const order: string[] = []
    const q = createCoverQueue(async file => { order.push(file.filename); return file.filename })
    const all = [q.request(f('1.pdf')), q.request(f('2.pdf')), q.request(f('3.pdf')), q.request(f('9.pdf'), { priority: true })]
    await Promise.all(all)
    // 1 was already running; 9 goes next, ahead of 2 and 3.
    expect(order).toEqual(['1.pdf', '9.pdf', '2.pdf', '3.pdf'])
  })

  it('skips queued covers from a folder that was left', async () => {
    const gen = vi.fn(async (file: { filename: string }) => file.filename)
    const q = createCoverQueue(gen)
    const a = q.request(f('old1.pdf'))
    const b = q.request(f('old2.pdf'))
    q.newFolder()
    const c = q.request(f('new.pdf'))
    expect(await b).toBeNull()
    await Promise.all([a, c])
    expect(gen.mock.calls.map(c => c[0].filename)).toEqual(['old1.pdf', 'new.pdf'])
  })

  it('never drops the cover of the file on screen', async () => {
    // Canvas may ask for the new folder's current cover in the same commit,
    // just before the grid announces the new folder.
    const gen = vi.fn(async (file: { filename: string }) => file.filename)
    const q = createCoverQueue(gen)
    const busy = q.request(f('busy.pdf'))
    const shown = q.request(f('shown.pdf'), { priority: true })
    q.newFolder()
    expect(await shown).toBe('shown.pdf')
    await busy
  })
})
