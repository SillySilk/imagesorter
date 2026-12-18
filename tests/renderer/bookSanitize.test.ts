import { describe, it, expect } from 'vitest'
import { neuterLocalUrls, isTextType } from '../../src/renderer/src/books/sanitize'

describe('neuterLocalUrls', () => {
  it('breaks aperture: references so a book cannot reach local files', () => {
    // aperture://\\host\share\x.png would make the main process open a UNC
    // path (NTLM credential leak); any aperture:// lets a book read local files.
    const out = neuterLocalUrls('<img src="aperture://%5C%5Chost%5Cs%5Cx.png"/><link href="APERTURE://C:/a.css"/>')
    expect(out).not.toMatch(/aperture:/i)
  })
  it('breaks file: references too', () => {
    expect(neuterLocalUrls('url(file://///host/share/x.png)')).not.toMatch(/file:/i)
  })
  it("leaves foliate's own blob:file:/// resource URLs alone", () => {
    // In the packaged app blob URLs look like blob:file:///uuid. Breaking them
    // blanked every image in every book.
    const s = '<img src="blob:file:///0b1c-22"/><style>a{background:url(blob:file:///9f)}</style>'
    expect(neuterLocalUrls(s)).toBe(s)
  })

  it('leaves ordinary text and relative links alone', () => {
    const s = '<p>A file: the aperture of a lens</p><img src="images/a.png"/>'
    expect(neuterLocalUrls(s)).toBe('<p>A file: the aperture of a lens</p><img src="images/a.png"/>')
  })
})

describe('isTextType', () => {
  it('covers markup and css', () => {
    for (const t of ['application/xhtml+xml', 'text/html', 'text/css', 'image/svg+xml', 'application/xml']) expect(isTextType(t)).toBe(true)
    expect(isTextType('image/jpeg')).toBe(false)
  })
})
