import { useEffect, useRef, useState } from 'react'
import type { FileInfo } from '../../context/AppContext'
import type { BookSettings } from '../../../../main/config'
import { loadFoliate, openBookFile, metaText, type FoliateView, type RelocateDetail } from '../../books/foliate'
import { setActiveReader, setBookInfo, getBookInfo } from '../../books/readerBridge'
import { neuterLocalUrls } from '../../books/sanitize'

interface Props {
  file: FileInfo
  settings: BookSettings
  /** Reflowable font size changes come from the reader (Ctrl+wheel), so it
   * hands the new value back to be saved with the other settings. */
  onSettings: (next: BookSettings) => void
  /** The canvas element: key and wheel events inside the book's iframe are
   * re-dispatched here and on document so the action router still sees them. */
  forwardTarget: HTMLElement | null
}

export const THEMES: Record<BookSettings['theme'], { bg: string; fg: string; link: string }> = {
  dark: { bg: '#0d0a0e', fg: '#e8e1d6', link: '#d79aa6' },
  sepia: { bg: '#f4ecd8', fg: '#3b2f22', link: '#8a3b12' },
  light: { bg: '#ffffff', fg: '#1a1a1a', link: '#7a1f33' }
}

const FONTS: Record<BookSettings['font'], string> = {
  serif: "'Cormorant Garamond', Georgia, 'Times New Roman', serif",
  sans: "Inter, 'Segoe UI', Arial, sans-serif"
}

function bookCss(s: BookSettings): string {
  const t = THEMES[s.theme]
  return `
    html { color-scheme: ${s.theme === 'dark' ? 'dark' : 'light'}; }
    html, body { background: ${t.bg} !important; color: ${t.fg} !important; }
    body { font-family: ${FONTS[s.font]} !important; font-size: ${s.font_size}% !important; }
    p, li, blockquote, dd, div { line-height: ${s.line_height} !important; }
    /* Books often hard-code dark text for a white page; on dark or sepia that
       vanishes. Every element inherits the theme colour instead. */
    body *:not(a) { color: inherit !important; }
    a:link, a:visited { color: ${t.link} !important; }
    pre { white-space: pre-wrap !important; }
  `
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

export default function BookReader({ file, settings, onSettings, forwardTarget }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<FoliateView | null>(null)
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const onSettingsRef = useRef(onSettings)
  onSettingsRef.current = onSettings
  const forwardRef = useRef(forwardTarget)
  forwardRef.current = forwardTarget
  const zoomRef = useRef<number | null>(null)   // fixed layout numeric zoom, null = fit
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  // Open the book. Everything is torn down when the file changes.
  useEffect(() => {
    let cancelled = false
    let saveTimer: number | null = null
    let pendingSave: { cfi: string; fraction: number } | null = null
    const savePending = async (): Promise<void> => {
      const p = pendingSave
      pendingSave = null
      if (p) await window.api.books.setPosition({ filePath: file.full_path, ...p })
    }
    setError(null)
    setReady(false)
    zoomRef.current = null

    const open = async () => {
      const { makeBook } = await loadFoliate()
      const blob = await openBookFile(file.full_path)
      if (cancelled) return
      const book = await makeBook(blob)
      if (cancelled) return
      // Untrusted book text: stop it naming aperture:// or file:// URLs. Every
      // string resource, whatever type the book declares for it. (The main
      // process separately refuses UNC paths it never issued — see servePolicy.)
      book.transformTarget?.addEventListener('data', ((e: CustomEvent<{ data: unknown; type: string }>) => {
        const d = e.detail
        d.data = Promise.resolve(d.data).then(x => typeof x === 'string' ? neuterLocalUrls(x) : x)
      }) as EventListener)
      const spread = settingsRef.current.spread
      if (book.rendition && spread !== 'auto') book.rendition.spread = spread === 'single' ? 'none' : 'both'

      const view = document.createElement('foliate-view') as FoliateView
      view.style.width = '100%'
      view.style.height = '100%'
      view.style.display = 'block'
      hostRef.current?.append(view)
      viewRef.current = view
      await view.open(book)
      if (cancelled) return

      // Key and wheel events inside the book's iframe never reach the parent
      // document. Re-dispatch them so the router turns pages as usual.
      view.addEventListener('load', ((e: CustomEvent<{ doc: Document }>) => {
        const doc = e.detail.doc
        doc.addEventListener('keydown', ev => {
          document.dispatchEvent(new KeyboardEvent('keydown', {
            key: ev.key, code: ev.code, ctrlKey: ev.ctrlKey, metaKey: ev.metaKey, shiftKey: ev.shiftKey, altKey: ev.altKey, cancelable: true
          }))
        })
        doc.addEventListener('wheel', ev => {
          ev.preventDefault()
          forwardRef.current?.dispatchEvent(new WheelEvent('wheel', {
            deltaY: ev.deltaY, deltaX: ev.deltaX, ctrlKey: ev.ctrlKey, metaKey: ev.metaKey, bubbles: true, cancelable: true
          }))
        }, { passive: false })
      }) as EventListener)

      view.addEventListener('relocate', ((e: CustomEvent<RelocateDetail>) => {
        const d = e.detail
        const prev = getBookInfo()
        if (prev) {
          setBookInfo({
            ...prev,
            fraction: d.fraction ?? 0,
            page: d.location ? { current: d.location.current + 1, total: d.location.total } : undefined,
            tocLabel: d.tocItem?.label?.trim(),
            tocHref: d.tocItem?.href
          })
        }
        if (saveTimer) window.clearTimeout(saveTimer)
        pendingSave = d.cfi ? { cfi: d.cfi, fraction: d.fraction ?? 0 } : null
        saveTimer = window.setTimeout(() => { void savePending() }, 500)
      }) as EventListener)

      setBookInfo({
        title: metaText(view.book.metadata?.title) || file.filename,
        author: metaText(view.book.metadata?.author),
        toc: view.book.toc ?? [],
        fixedLayout: view.isFixedLayout,
        fraction: 0
      })

      applySettings(view, settingsRef.current, zoomRef.current)
      const saved = await window.api.books.getPosition({ filePath: file.full_path })
      if (cancelled) return
      await view.init({ lastLocation: saved?.cfi })
      if (cancelled) return

      setActiveReader({
        prev: () => { view.goLeft() },
        next: () => { view.goRight() },
        first: () => { view.goToFraction(0) },
        last: () => { view.goToFraction(1) },
        goTo: href => { view.goTo(href) },
        flush: () => {
          if (saveTimer) { window.clearTimeout(saveTimer); saveTimer = null }
          return savePending()
        },
        zoom: delta => {
          if (view.isFixedLayout) {
            const base = zoomRef.current ?? 1
            zoomRef.current = clamp(Math.round((base + delta * 0.25) * 100) / 100, 0.25, 4)
            view.renderer.setAttribute('zoom', String(zoomRef.current))
          } else {
            const s = settingsRef.current
            onSettingsRef.current({ ...s, font_size: clamp(s.font_size + delta * 10, 70, 200) })
          }
        }
      })
      setReady(true)
    }

    open().catch(e => {
      if (cancelled) return
      setError(e instanceof Error ? e.message : String(e))
    })

    return () => {
      cancelled = true
      if (saveTimer) window.clearTimeout(saveTimer)
      setActiveReader(null)
      setBookInfo(null)
      const view = viewRef.current
      viewRef.current = null
      if (view) {
        const book = view.book
        view.close()
        view.remove()
        // PDFs: release the PDF.js document and its worker (view.close doesn't).
        try { book?.destroy?.() } catch { /* already gone */ }
      }
    }
    // Spread changes need a reopen for fixed-layout books (foliate reads it at open).
  }, [file.full_path, settings.spread])

  // Picking fit page / fit width drops any manual zoom.
  const lastFitRef = useRef(settings.fit)
  // Live settings: no reopen.
  useEffect(() => {
    if (lastFitRef.current !== settings.fit) { lastFitRef.current = settings.fit; zoomRef.current = null }
    const view = viewRef.current
    if (view && ready) applySettings(view, settings, zoomRef.current)
  }, [ready, settings.theme, settings.font, settings.font_size, settings.line_height, settings.margin, settings.fit])

  const theme = THEMES[settings.theme]
  return (
    <div className="book-reader" style={{ background: theme.bg }}>
      <div ref={hostRef} className="book-host" />
      {ready && (
        <>
          <div className="book-edge left" title="Previous page" onClick={() => viewRefPrev(viewRef.current)} />
          <div className="book-edge right" title="Next page" onClick={() => viewRefNext(viewRef.current)} />
        </>
      )}
      {error && (
        <div className="book-error">Couldn't open this book: {error}</div>
      )}
    </div>
  )
}

function viewRefPrev(v: FoliateView | null) { v?.goLeft() }
function viewRefNext(v: FoliateView | null) { v?.goRight() }

function applySettings(view: FoliateView, s: BookSettings, zoom: number | null): void {
  const r = view.renderer
  if (view.isFixedLayout) {
    r.setAttribute('zoom', zoom !== null ? String(zoom) : (s.fit === 'width' ? 'fit-width' : 'fit-page'))
    return
  }
  r.setAttribute('flow', 'paginated')
  r.setAttribute('margin', '48px')
  r.setAttribute('gap', `${clamp(Math.round(s.margin / 8), 0, 20)}%`)
  r.setAttribute('max-inline-size', '720px')
  r.setAttribute('max-column-count', s.spread === 'single' ? '1' : '2')
  r.setStyles?.(bookCss(s))
}
