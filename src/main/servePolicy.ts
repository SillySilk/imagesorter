// Which paths aperture:// may read. The renderer — and through it untrusted
// book content — can ask for any URL, so the main process decides here.
//
// Local drive paths are served (the app is a viewer for the user's own disk).
// Network (UNC) paths are served only when the app itself produced them, from
// a folder scan or a file operation: a UNC request makes Windows authenticate
// to that host, so a book naming \\attacker\share would leak credentials.
// Device namespaces (\\?\, \\.\) are never served.

const norm = (p: string): string => p.replace(/\//g, '\\').toLowerCase()

export class ServePolicy {
  private issued = new Set<string>()

  issue(paths: Iterable<string>): void {
    for (const p of paths) this.issued.add(norm(p))
  }

  allows(filePath: string): boolean {
    const p = norm(filePath)
    if (p.startsWith('\\\\?\\') || p.startsWith('\\\\.\\')) return false
    if (p.startsWith('\\\\')) return this.issued.has(p)
    return /^[a-z]:\\/.test(p)
  }
}
