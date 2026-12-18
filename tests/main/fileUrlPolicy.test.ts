import { describe, it, expect } from 'vitest'
import { allowFileUrl, allowFrameNavigation } from '../../src/main/fileUrlPolicy'

// The packaged renderer runs from file://, so CSP 'self' matches every file:
// URL. A book can name one with an HTML entity (file&#58;//host/x.js) that no
// text filter catches. The main process therefore decides which file: URLs load.
const ROOT = 'C:\\AI\\Apps\\Aperture\\dist\\win-unpacked\\resources\\app.asar\\out\\renderer'

describe('allowFileUrl', () => {
  it('loads the app’s own renderer files', () => {
    expect(allowFileUrl('file:///C:/AI/Apps/Aperture/dist/win-unpacked/resources/app.asar/out/renderer/index.html', ROOT)).toBe(true)
    expect(allowFileUrl('file:///C:/AI/Apps/Aperture/dist/win-unpacked/resources/app.asar/out/renderer/foliate/vendor/pdfjs/pdf.mjs', ROOT)).toBe(true)
  })

  it('refuses a file:// URL with a host (SMB credential leak)', () => {
    expect(allowFileUrl('file://evil.example/share/x.js', ROOT)).toBe(false)
  })

  it('refuses local files outside the renderer (book-script execution)', () => {
    expect(allowFileUrl('file:///C:/Users/me/Downloads/evil.js', ROOT)).toBe(false)
  })

  it('refuses ../ escapes and look-alike prefixes', () => {
    expect(allowFileUrl('file:///C:/AI/Apps/Aperture/dist/win-unpacked/resources/app.asar/out/renderer/../../../../evil.js', ROOT)).toBe(false)
    expect(allowFileUrl('file:///C:/AI/Apps/Aperture/dist/win-unpacked/resources/app.asar/out/renderer-evil/x.js', ROOT)).toBe(false)
  })
})

describe('allowFrameNavigation', () => {
  it('lets the reader load book sections (blob:) and blank frames', () => {
    expect(allowFrameNavigation('blob:file:///6f1c-…')).toBe(true)
    expect(allowFrameNavigation('about:blank')).toBe(true)
  })

  it('refuses a book frame navigating to a local or network document', () => {
    // <meta http-equiv=refresh content="0;url=file&#58;//host/x.html">
    expect(allowFrameNavigation('file://host/x.html')).toBe(false)
    expect(allowFrameNavigation('file:///C:/evil.html')).toBe(false)
    expect(allowFrameNavigation('https://example.com/')).toBe(false)
  })
})
