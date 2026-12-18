import React, { useEffect, useState, useRef, useCallback } from 'react'
import { useApp } from '../context/AppContext'
import { formatBytes, formatDate } from '../utils/formatters'
import QueueGrid from './QueueGrid'

interface Metadata {
  width: number
  height: number
  format: string
  size: number
  created: string
  color_space?: string
}

export default function Inspector() {
  const { state, dispatch } = useApp()
  const { files, currentIndex, dispositions, config, filesToken } = state
  const currentFile = files[currentIndex] || null

  const [meta, setMeta] = useState<Metadata | null>(null)
  const [histogram, setHistogram] = useState<number[] | null>(null)

  const histoRef = useRef<HTMLCanvasElement>(null)
  const [bookInfo, setBookInfo] = useState<{ size: number; modified: string } | null>(null)
  const isBook = currentFile?.type === 'book'

  // Load metadata when file changes
  useEffect(() => {
    setBookInfo(null)
    if (!currentFile || currentFile.type === 'video') { setMeta(null); setHistogram(null); return }
    let cancelled = false
    if (currentFile.type === 'book') {
      // Not an image: no dimensions or histogram, just the file facts.
      setMeta(null); setHistogram(null)
      window.api.books.fileInfo({ filePath: currentFile.full_path })
        .then(i => { if (!cancelled) setBookInfo(i) })
        .catch(() => {})
      return () => { cancelled = true }
    }
    window.api.image.metadata({ filePath: currentFile.full_path })
      .then(m => { if (!cancelled) setMeta(m) })
      .catch(() => {})
    window.api.image.histogram({ filePath: currentFile.full_path })
      .then(h => { if (!cancelled) setHistogram(h) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [currentFile?.full_path])

  // Draw histogram
  useEffect(() => {
    const canvas = histoRef.current
    if (!canvas || !histogram) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const w = canvas.width, h = canvas.height
    ctx.clearRect(0, 0, w, h)
    const max = Math.max(1, ...histogram.map(v => Math.log1p(v)))
    const barW = w / 256
    const grad = ctx.createLinearGradient(0, 0, w, 0)
    grad.addColorStop(0, '#2a0a13')
    grad.addColorStop(0.5, '#88858a')
    grad.addColorStop(1, '#f4f2ee')
    ctx.fillStyle = grad
    for (let i = 0; i < 256; i++) {
      const barH = (Math.log1p(histogram[i]) / max) * h
      ctx.fillRect(i * barW, h - barH, barW + 0.5, barH)
    }
  }, [histogram])

  const disposition = currentFile ? dispositions[currentFile.full_path] : null

  return (
    <aside className="inspector">
      <div className="inspector-section">
        <h4>File <span className="num">{files.length > 0 ? `${currentIndex + 1} / ${files.length}` : '—'}</span></h4>
        {currentFile ? (
          <>
            <div className="kv"><span className="k">name</span><span className="v" style={{ fontSize: 10 }}>{currentFile.filename}</span></div>
            {bookInfo && <>
              <div className="kv"><span className="k">size</span><span className="v">{formatBytes(bookInfo.size)}</span></div>
              <div className="kv"><span className="k">format</span><span className="v">{currentFile.filename.split('.').pop()?.toUpperCase()}</span></div>
              <div className="kv"><span className="k">modified</span><span className="v">{formatDate(bookInfo.modified)}</span></div>
            </>}
            {meta && <>
              <div className="kv"><span className="k">size</span><span className="v">{formatBytes(meta.size)}</span></div>
              <div className="kv"><span className="k">dim</span><span className="v">{meta.width} × {meta.height}</span></div>
              <div className="kv"><span className="k">format</span><span className="v">{meta.format}{meta.color_space ? ` · ${meta.color_space}` : ''}</span></div>
              <div className="kv"><span className="k">created</span><span className="v">{formatDate(meta.created)}</span></div>
            </>}
          </>
        ) : (
          <div style={{ color: 'var(--text-mute)', fontFamily: 'var(--mono)', fontSize: 10 }}>no file loaded</div>
        )}
      </div>

      {!isBook && <div className="inspector-section">
        <h4>Exposure</h4>
        <div className="histo">
          {histogram
            ? <canvas ref={histoRef} width={248} height={56} style={{ width: '100%', height: '100%' }} />
            : <div style={{ width: '100%', height: '100%', background: 'linear-gradient(90deg, #2a0a13 0%, #8a1f33 50%, #e8d9b8 92%, #fff 100%)', opacity: 0.3 }} />
          }
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontFamily: 'var(--mono)', fontSize: 9, color: 'var(--text-mute)', letterSpacing: '0.18em' }}>
          <span>0</span><span>64</span><span>128</span><span>192</span><span>255</span>
        </div>
      </div>}

      <div className="inspector-section">
        <h4>Disposition</h4>
        <div className="kv">
          <span className="k">dest</span>
          <span className="v serif">{config?.keep ? config.keep.split(/[\\/]/).pop() : '—'}</span>
        </div>
        <div className="kv">
          <span className="k">action</span>
          <span className="v" style={{
            color: disposition === 'kept' ? '#98c486'
              : disposition === 'rejected' ? 'var(--wine-3)'
              : 'var(--text-3)'
          }}>
            {disposition === 'kept' ? 'KEPT'
              : disposition === 'rejected' ? 'REJECTED'
              : disposition === 'skipped' ? 'SKIPPED'
              : '—'}
          </span>
        </div>
        <div className="kv"><span className="k">tags</span><span className="v">—</span></div>
      </div>

      <QueueGrid />

    </aside>
  )
}
