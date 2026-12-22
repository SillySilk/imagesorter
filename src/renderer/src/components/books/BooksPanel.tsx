import { useApp } from '../../context/AppContext'
import type { BookSettings } from '../../../../main/config'
import { Seg } from '../preferences/forms/Field'
import QueueGrid from '../QueueGrid'
import { useBookInfo, getActiveReader } from '../../books/readerBridge'
import { saveBookSettings } from '../../books/settings'
import type { TocItem } from '../../books/foliate'

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

function Stepper({ value, onDown, onUp }: { value: string; onDown: () => void; onUp: () => void }) {
  return (
    <div className="book-stepper">
      <button className="icon-btn" onClick={onDown} aria-label="Less">−</button>
      {value && <span>{value}</span>}
      <button className="icon-btn" onClick={onUp} aria-label="More">+</button>
    </div>
  )
}

function Toc({ items, current, depth = 0 }: { items: TocItem[]; current?: string; depth?: number }) {
  return (
    <>
      {items.map((item, i) => (
        <div key={`${depth}-${i}-${item.href}`}>
          <button
            className={`book-toc-item${item.href === current ? ' current' : ''}`}
            style={{ paddingLeft: 10 + depth * 14 }}
            onClick={() => getActiveReader()?.goTo(item.href)}
            title={item.label}
          >
            {item.label?.trim()}
          </button>
          {item.subitems?.length ? <Toc items={item.subitems} current={current} depth={depth + 1} /> : null}
        </div>
      ))}
    </>
  )
}

export default function BooksPanel() {
  const { state, dispatch } = useApp()
  const info = useBookInfo()
  const config = state.config
  const currentFile = state.files[state.currentIndex]
  const reading = !!info && currentFile?.type === 'book'
  const s = config?.utilities?.books

  const set = (patch: Partial<BookSettings>) => {
    if (config && s) saveBookSettings(config, { ...s, ...patch }, dispatch)
  }

  return (
    <aside className="panel books-panel">
      <section>
        <h2>{reading ? info.title : 'Books'}</h2>
        {reading ? (
          <>
            {info.author && <div className="book-author">{info.author}</div>}
            <div className="book-row"><span>Read so far</span><span>
                {info.fixedLayout && info.page ? `page ${info.page.current} of ${info.page.total}` : `${Math.round(info.fraction * 100)}%`}
              </span></div>
            {info.tocLabel && (
              <div className="book-row"><span>Chapter</span><span className="path">{info.tocLabel}</span></div>
            )}
          </>
        ) : (
          <p className="quiet">Pick a book or PDF below, or open one from the File menu.</p>
        )}
      </section>

      {reading && info.toc.length > 0 && (
        <section>
          <h2>Contents</h2>
          <div className="book-toc"><Toc items={info.toc} current={info.tocHref} /></div>
        </section>
      )}

      {reading && s && (
        <section className="book-settings">
          <h2>Page</h2>
          {info.fixedLayout ? (
            <>
              <div className="book-row"><span>Fit</span>
                <Seg value={s.fit} onChange={v => set({ fit: v as BookSettings['fit'] })}
                  options={[{ value: 'page', label: 'Page' }, { value: 'width', label: 'Width' }]} />
              </div>
              <div className="book-row"><span>Zoom</span>
                <Stepper value="" onDown={() => getActiveReader()?.zoom(-1)} onUp={() => getActiveReader()?.zoom(1)} />
              </div>
            </>
          ) : (
            <>
              <div className="book-row"><span>Lettering</span>
                <Seg value={s.font} onChange={v => set({ font: v as BookSettings['font'] })}
                  options={[{ value: 'serif', label: 'Serif' }, { value: 'sans', label: 'Sans' }]} />
              </div>
              <div className="book-row"><span>Size</span>
                <Stepper value={`${s.font_size}%`}
                  onDown={() => set({ font_size: clamp(s.font_size - 10, 70, 200) })}
                  onUp={() => set({ font_size: clamp(s.font_size + 10, 70, 200) })} />
              </div>
              <div className="book-row"><span>Line spacing</span>
                <Stepper value={s.line_height.toFixed(1)}
                  onDown={() => set({ line_height: clamp(Math.round((s.line_height - 0.1) * 10) / 10, 1, 2.4) })}
                  onUp={() => set({ line_height: clamp(Math.round((s.line_height + 0.1) * 10) / 10, 1, 2.4) })} />
              </div>
              <div className="book-row"><span>Margins</span>
                <Stepper value={`${s.margin}`}
                  onDown={() => set({ margin: clamp(s.margin - 16, 0, 160) })}
                  onUp={() => set({ margin: clamp(s.margin + 16, 0, 160) })} />
              </div>
              <div className="book-row"><span>Paper</span>
                <Seg value={s.theme} onChange={v => set({ theme: v as BookSettings['theme'] })}
                  options={[{ value: 'dark', label: 'Dark' }, { value: 'sepia', label: 'Sepia' }, { value: 'light', label: 'Light' }]} />
              </div>
            </>
          )}
          <div className="book-row"><span>Pages at once</span>
            <Seg value={s.spread} onChange={v => set({ spread: v as BookSettings['spread'] })}
              options={[{ value: 'auto', label: 'Auto' }, { value: 'single', label: '1' }, { value: 'double', label: '2' }]} />
          </div>
        </section>
      )}

      <QueueGrid />
    </aside>
  )
}
