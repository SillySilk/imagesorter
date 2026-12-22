export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

/** Readable name for a KeyboardEvent.code (or .key) from key_mappings. */
export function formatKey(key: string): string {
  const map: Record<string, string> = {
    ArrowUp: 'Up arrow', ArrowDown: 'Down arrow', ArrowLeft: 'Left arrow', ArrowRight: 'Right arrow',
    Escape: 'Esc', PageUp: 'Page up', PageDown: 'Page down'
  }
  if (map[key]) return map[key]
  const code = /^(?:Key|Digit)(.)$/.exec(key)
  if (code) return code[1]
  return key.length === 1 ? key.toUpperCase() : key.replace(/([a-z])([A-Z0-9])/g, '$1 $2')
}

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

/** Final segment of a Windows or POSIX path. */
export const lastPart = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? p
