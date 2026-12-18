import { describe, it, expect } from 'vitest'
import { samePath } from '../../src/renderer/src/utils/paths'

describe('samePath', () => {
  it('ignores case and slash direction', () => {
    // A file passed as C:/x/a.epub must still be found in a scan that
    // returns C:\x\a.epub, or opening it never selects it.
    expect(samePath('C:/Books/Alice.epub', 'c:\\books\\alice.EPUB')).toBe(true)
  })
  it('different files differ', () => {
    expect(samePath('C:\\a.epub', 'C:\\b.epub')).toBe(false)
  })
})
