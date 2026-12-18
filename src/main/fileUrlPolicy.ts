import path from 'path'
import { fileURLToPath } from 'url'

// The packaged renderer is loaded from file://, so the CSP's 'self' matches
// every file: URL — including file://host/share/... (Windows authenticates to
// that host: an NTLM credential leak) and any local .js a book names. Text
// filtering can't close this: HTML entities (file&#58;//) get past any regex.
// So the main process cancels every file: request outside the app's own
// renderer folder, and book frames may only navigate to blob:/about:.

/** True only for a host-less file: URL inside `rendererRoot`. */
export function allowFileUrl(url: string, rendererRoot: string): boolean {
  let u: URL
  try { u = new URL(url) } catch { return false }
  if (u.protocol !== 'file:') return false
  if (u.host !== '') return false
  let p: string
  try { p = fileURLToPath(u, { windows: true }) } catch { return false }
  const root = path.win32.resolve(rendererRoot).toLowerCase()
  const target = path.win32.resolve(p).toLowerCase()
  return target === root || target.startsWith(root + '\\')
}

/** Where a sub-frame (a book section) may navigate. */
export function allowFrameNavigation(url: string): boolean {
  return /^blob:/i.test(url) || /^about:(blank|srcdoc)$/i.test(url)
}
