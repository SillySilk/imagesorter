// Book content is untrusted. Scripts are blocked by CSP; this closes the other
// door: a book referencing aperture:// or file:// URLs directly. aperture://
// reads any local path through the main process (a UNC path there leaks the
// user's Windows credentials to a remote host), and file:// can do the same.

/** Rewrites `aperture:` / `file:` URL schemes (in attributes or CSS url()) so
 * they no longer resolve. Plain prose that happens to say "file:" is left be:
 * only a scheme followed by `/` or `\` (or its %-encoding) is touched. */
export function neuterLocalUrls(text: string): string {
  return text.replace(/(?<!blob:)\b(aperture|file):(?=\s*(?:[\\/]|%5c|%2f))/gi, 'blocked:')
}

export function isTextType(type: string): boolean {
  return /html|xml|css|svg/i.test(type)
}
