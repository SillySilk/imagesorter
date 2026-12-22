import React, { useEffect, useState, useRef, useCallback } from 'react'
import { useApp } from '../context/AppContext'
import { formatBytes, lastPart } from '../utils/formatters'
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
  const { files, currentIndex, config } = state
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
    ctx.fillStyle = getComputedStyle(canvas).color
    for (let i = 0; i < 256; i++) {
      const barH = (Math.log1p(histogram[i]) / max) * h
      ctx.fillRect(i * barW, h - barH, barW + 0.5, barH)
    }
  }, [histogram])

  const facts: [string, string][] = meta
    ? [
        ...(meta.width ? [['Size', `${meta.width} × ${meta.height}`] as [string, string]] : []),
        ['File', formatBytes(meta.size)],
        ['Format', meta.color_space ? `${meta.format}, ${meta.color_space.replace('srgb', 'sRGB')}` : meta.format],
        ['Created', meta.created]
      ]
    : bookInfo && currentFile
      ? [
          ['File', formatBytes(bookInfo.size)],
          ['Format', currentFile.filename.split('.').pop()?.toUpperCase() ?? ''],
          ['Changed', bookInfo.modified]
        ]
      : []

  return (
    <aside className="panel">
      {facts.length > 0 && (
        <section>
          <h2>Details</h2>
          <dl className="facts">
            {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
        </section>
      )}

      {currentFile?.type === 'image' && histogram?.some(v => v > 0) && (
        <section>
          <h2>Dark to light</h2>
          <canvas ref={histoRef} className="histo" width={616} height={112} aria-label="How much of the picture is dark, middling and light" />
        </section>
      )}

      <section>
        <h2>Kept files go to</h2>
        <div className="keep-row">
          {config?.keep
            ? <span className="path" title={config.keep}>{lastPart(config.keep)}</span>
            : <span className="quiet">Nowhere yet. Keep skips past them.</span>}
          <button className="btn small" onClick={() => dispatch({ type: 'OPEN_SETTINGS' })}>
            {config?.keep ? 'Change' : 'Choose'}
          </button>
        </div>
      </section>

      <QueueGrid />
    </aside>
  )
}
