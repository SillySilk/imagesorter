import { describe, it, expect } from 'vitest'
import { formatKey, lastPart, plural } from '../../src/renderer/src/utils/formatters'

describe('formatKey', () => {
  it('names keys the way they are printed on the keyboard', () => {
    expect(['KeyG', 'Digit4', 'f', 'Space', 'ArrowUp', 'BracketLeft', 'F5'].map(formatKey))
      .toEqual(['G', '4', 'F', 'Space', 'Up arrow', 'Bracket Left', 'F5'])
  })
})

describe('lastPart', () => {
  it('ignores a trailing slash', () => {
    expect(lastPart('D:\\Photos\\Keep\\')).toBe('Keep')
    expect(lastPart('/home/me/pics')).toBe('pics')
  })
})

describe('plural', () => {
  it('only adds an s when there is not exactly one', () => {
    expect([plural(0, 'file'), plural(1, 'file'), plural(2, 'file')]).toEqual(['0 files', '1 file', '2 files'])
  })
})
