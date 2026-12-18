// Typed entry points to the vendored foliate-js (src/renderer/public/foliate).
// It ships as native ES modules with relative dynamic imports and
// import.meta.url lookups, so it is served as static files and loaded at
// runtime rather than bundled — Vite would rewrite those paths.

export interface TocItem { label: string; href: string; subitems?: TocItem[] }

export interface FoliateBook {
  toc?: TocItem[]
  dir?: 'ltr' | 'rtl'
  metadata?: { title?: unknown; author?: unknown }
  rendition?: { layout?: string; spread?: string }
  sections: unknown[]
  getCover?: () => Promise<Blob | null> | Blob | null
  /** PDFs: releases the PDF.js document and its Web Worker. */
  destroy?: () => void
  /** Fires 'data' for each resource before it becomes a blob: URL. */
  transformTarget?: EventTarget
}

export interface RelocateDetail {
  cfi: string
  fraction: number
  tocItem?: { label?: string; href?: string }
  location?: { current: number; next?: number; total: number }
}

export interface FoliateRenderer extends HTMLElement {
  setStyles?: (css: string) => void
  next(): Promise<void>
  prev(): Promise<void>
}

export interface FoliateView extends HTMLElement {
  book: FoliateBook
  renderer: FoliateRenderer
  isFixedLayout: boolean
  lastLocation: RelocateDetail | null
  open(book: File | FoliateBook): Promise<void>
  close(): void
  init(opts: { lastLocation?: string }): Promise<void>
  goTo(target: string | number): Promise<unknown>
  goToFraction(f: number): Promise<void>
  goLeft(): Promise<void>
  goRight(): Promise<void>
  prev(): Promise<void>
  next(): Promise<void>
}

interface FoliateModule {
  makeBook(file: File): Promise<FoliateBook>
}

let loading: Promise<FoliateModule> | null = null

/** Loads view.js once; it registers the <foliate-view> custom element. */
export function loadFoliate(): Promise<FoliateModule> {
  if (!loading) {
    const url = new URL('foliate/view.js', document.baseURI).href
    loading = import(/* @vite-ignore */ url) as Promise<FoliateModule>
    loading.catch(() => { loading = null })
  }
  return loading
}

/** Reads a book over aperture:// (buffer-served, so no file handle lingers). */
export async function openBookFile(filePath: string): Promise<File> {
  const res = await fetch(`aperture://${encodeURIComponent(filePath)}`)
  if (!res.ok) throw new Error(`could not read the file (${res.status})`)
  const name = filePath.split(/[\\/]/).pop() || 'book'
  return new File([await res.blob()], name)
}

/** foliate metadata strings can be plain, language maps, or contributor objects. */
export function metaText(x: unknown): string {
  if (!x) return ''
  if (typeof x === 'string') return x
  if (Array.isArray(x)) return x.map(metaText).filter(Boolean).join(', ')
  if (typeof x === 'object') {
    const o = x as Record<string, unknown>
    if ('name' in o) return metaText(o.name)
    const first = Object.values(o)[0]
    return typeof first === 'string' ? first : ''
  }
  return ''
}
