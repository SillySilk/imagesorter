import { describe, it, expect, vi } from 'vitest'
import { generateCover, type CoverDeps } from '../../src/renderer/src/books/covers'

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
