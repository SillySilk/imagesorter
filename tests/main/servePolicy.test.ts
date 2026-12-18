import { describe, it, expect } from 'vitest'
import { ServePolicy } from '../../src/main/servePolicy'

describe('ServePolicy', () => {
  it('serves ordinary local drive paths', () => {
    expect(new ServePolicy().allows('C:\\Photos\\a.jpg')).toBe(true)
    expect(new ServePolicy().allows('D:/Books/x.epub')).toBe(true)
  })

  it('refuses a UNC path the app never issued', () => {
    // A book referencing aperture://\\host\share\x makes Windows authenticate
    // to that host — an NTLM credential leak.
    const p = new ServePolicy()
    expect(p.allows('\\\\evil.example\\share\\x.png')).toBe(false)
    expect(p.allows('//evil.example/share/x.png')).toBe(false)
  })

  it('serves a UNC path that came from a folder scan', () => {
    // Libraries on a NAS must keep working.
    const p = new ServePolicy()
    p.issue(['\\\\NAS\\Photos\\a.jpg'])
    expect(p.allows('\\\\nas\\photos\\A.JPG')).toBe(true)
    expect(p.allows('\\\\NAS\\Photos\\other.jpg')).toBe(false)
  })

  it('refuses device and relative paths', () => {
    const p = new ServePolicy()
    p.issue(['\\\\?\\C:\\a.jpg'])
    expect(p.allows('\\\\?\\C:\\a.jpg')).toBe(false)
    expect(p.allows('\\\\.\\PhysicalDrive0')).toBe(false)
    expect(p.allows('a.jpg')).toBe(false)
  })
})
