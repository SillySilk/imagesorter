import React, { useRef, useCallback, useState, useEffect } from 'react'
import { useApp } from '../context/AppContext'
import {
  IcPrev, IcNext, IcCheck, IcX, IcShuffle, IcZoomIn, IcZoomOut,
  IcFull, IcFolder, IcFile, IcCopy, IcCropSelect
} from './Icons'
import CinemaPlayer from './utilities/CinemaPlayer'
import BookReader from './books/BookReader'
import { saveBookSettings } from '../books/settings'
import { ensureCover } from '../books/covers'
import { useActionRouter } from '../hooks/useActionRouter'
import { useFileActions } from '../hooks/useFileActions'
import { useLoadFolder } from '../hooks/useLoadFolder'
import { useLoadFile } from '../hooks/useLoadFile'
import { lastPart } from '../utils/formatters'
import observatory from '../assets/observatory.webp'

export default function Canvas() {
  const { state, dispatch } = useApp()
  const { files, currentIndex, mode, zoom, fitMode, panOffset, config } = state
  const containerRef = useRef<HTMLDivElement>(null)
  const imageFrameRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)

  // Scope pointer/wheel actions to the canvas so clicks and scrolls over the
  // Inspector / Queue grid don't trigger keep/reject/next.
  useActionRouter(containerRef)
  // Same implementations the keyboard router uses, so the dock buttons, the
  // crop flow and the native context menu all record undo and session counts.
  const { keep, reject, deletePermanent } = useFileActions()
  const { loadFolder } = useLoadFolder()
  const { loadFile } = useLoadFile()

  const [selectionMode, setSelectionMode] = useState(false)
  const [selectionRect, setSelectionRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [copyFeedback, setCopyFeedback] = useState(false)
  const [cropFeedback, setCropFeedback] = useState<string | null>(null)
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null)
  const [frameSize, setFrameSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 })
  // The URL currently painted in the <img>. It lags `currentFile` by one decode:
  // we keep showing the previous frame until the next image has fully loaded, so
  // navigation never flashes the dark frame.
  const [displayedUrl, setDisplayedUrl] = useState<string | null>(null)
  const pendingUrlRef = useRef<string | null>(null)
  /** The picture that wouldn't decode (corrupt, or a format like camera RAW). */
  const [failedUrl, setFailedUrl] = useState<string | null>(null)

  const currentFile = files[currentIndex] || null
  const isVideo = currentFile?.type === 'video'
  const isBook = currentFile?.type === 'book'
  // The live reader in the Books tab, otherwise the book's cover.
  const isReading = isBook && state.railTab === 'books' && !!config
  const imageUrl = currentFile && !isBook ? `aperture://${encodeURIComponent(currentFile.full_path)}` : null

  // Cull/Sort shows a book as its cover (cached by the main process).
  const [cover, setCover] = useState<{ path: string; url: string | null } | null>(null)
  useEffect(() => {
    if (!isBook || isReading || !currentFile) return
    const path = currentFile.full_path
    let live = true
    ensureCover(currentFile, { priority: true }).then(p => {
      if (live) setCover({ path, url: p ? `aperture://${encodeURIComponent(p)}` : null })
    })
    return () => { live = false }
  }, [isBook, isReading, currentFile?.full_path])
  const coverUrl = cover && currentFile && cover.path === currentFile.full_path ? cover.url : undefined

  // Fit scale = largest scale (capped at 100%) that shows the whole image in
  // the frame. effectiveScale is the real on-screen scale: fit scale in fit
  // mode, otherwise the absolute zoom (1.0 == 100% native pixels).
  const fitScale = (naturalSize && frameSize.w > 0 && frameSize.h > 0)
    ? Math.min(frameSize.w / naturalSize.w, frameSize.h / naturalSize.h, 1)
    : 1
  const effectiveScale = fitMode ? fitScale : zoom

  // Refs for use inside stable callbacks
  const dragStartRef = useRef<{ x: number; y: number } | null>(null)
  const selectionRectRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null)
  const currentFileRef = useRef(files[currentIndex] || null)
  currentFileRef.current = files[currentIndex] || null
  const effectiveScaleRef = useRef(effectiveScale)
  effectiveScaleRef.current = effectiveScale
  const panOffsetRef = useRef(panOffset)
  panOffsetRef.current = panOffset
  const naturalSizeRef = useRef(naturalSize)
  naturalSizeRef.current = naturalSize
  const frameSizeRef = useRef(frameSize)
  frameSizeRef.current = frameSize
  // Drag-to-pan state (active when the image is zoomed past the frame).
  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null)
  const [isPanning, setIsPanning] = useState(false)

  // Track the frame's pixel size so fit scale stays correct on window resize.
  useEffect(() => {
    const el = imageFrameRef.current
    if (!el) return
    const measure = () => setFrameSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [currentFile?.full_path, isVideo, isReading])

  // Preload the next image off-screen and only swap the visible frame once it
  // has decoded. The previous frame stays on screen until then (no dark flash).
  // A pending-url ref discards stale loads when navigating faster than decode.
  useEffect(() => {
    if (!imageUrl || isVideo) {
      pendingUrlRef.current = null
      if (!imageUrl) { setDisplayedUrl(null); setNaturalSize(null) }
      return
    }
    pendingUrlRef.current = imageUrl
    const img = new Image()
    img.onload = () => {
      if (pendingUrlRef.current !== imageUrl) return
      setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight })
      setDisplayedUrl(imageUrl)
    }
    img.onerror = () => {
      if (pendingUrlRef.current !== imageUrl) return
      // Couldn't decode: say so rather than silently holding the prior image.
      setNaturalSize(null)
      setDisplayedUrl(null)
      setFailedUrl(imageUrl)
    }
    img.src = imageUrl
  }, [imageUrl, isVideo])

  // Publish the resolved fit scale so the readout and zoom steps use the real
  // on-screen scale even while in fit mode.
  useEffect(() => {
    if (fitMode && Math.abs(fitScale - zoom) > 0.001) {
      dispatch({ type: 'SET_FIT_SCALE', payload: fitScale })
    }
  }, [fitMode, fitScale, zoom, dispatch])

  // How far the image overflows the frame on each axis (0 when it fits). The
  // image is centered, so it can pan by ±overflow/2 before an edge hits the
  // frame edge.
  const overflowX = naturalSize ? Math.max(0, naturalSize.w * effectiveScale - frameSize.w) : 0
  const overflowY = naturalSize ? Math.max(0, naturalSize.h * effectiveScale - frameSize.h) : 0
  const isPannable = overflowX > 0 || overflowY > 0

  // Keep the pan offset within bounds when the scale or frame changes (e.g.
  // zooming out should never leave the image stranded off-center).
  useEffect(() => {
    const cx = Math.max(-overflowX / 2, Math.min(overflowX / 2, panOffset.x))
    const cy = Math.max(-overflowY / 2, Math.min(overflowY / 2, panOffset.y))
    if (cx !== panOffset.x || cy !== panOffset.y) {
      dispatch({ type: 'SET_PAN', payload: { x: cx, y: cy } })
    }
  }, [overflowX, overflowY, panOffset.x, panOffset.y, dispatch])

  // Exit selection mode on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectionMode) {
        e.stopPropagation()
        setSelectionMode(false)
        dragStartRef.current = null
        selectionRectRef.current = null
        setSelectionRect(null)
      }
    }
    document.addEventListener('keydown', onKey, { capture: true })
    return () => document.removeEventListener('keydown', onKey, { capture: true })
  }, [selectionMode])

  const showCopyFeedback = useCallback(() => {
    setCopyFeedback(true)
    setTimeout(() => setCopyFeedback(false), 1600)
  }, [])

  const showCropFeedback = useCallback((msg: string) => {
    setCropFeedback(msg)
    setTimeout(() => setCropFeedback(null), 1600)
  }, [])

  const handleCopyImage = useCallback(async () => {
    const cf = currentFileRef.current
    if (!cf) return
    const result = await window.api.image.copyToClipboard({ filePath: cf.full_path })
    if (result.ok) showCopyFeedback()
  }, [showCopyFeedback])

  // Pointer handlers for the selection overlay (pointer capture keeps tracking outside the element)
  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    if (!imageFrameRef.current) return
    const rect = imageFrameRef.current.getBoundingClientRect()
    dragStartRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top }
    selectionRectRef.current = null
    setSelectionRect(null)
  }, [])

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || !imageFrameRef.current) return
    const rect = imageFrameRef.current.getBoundingClientRect()
    const mx = Math.max(0, Math.min(rect.width, e.clientX - rect.left))
    const my = Math.max(0, Math.min(rect.height, e.clientY - rect.top))
    const ds = dragStartRef.current
    const newRect = {
      x: Math.min(ds.x, mx),
      y: Math.min(ds.y, my),
      w: Math.abs(mx - ds.x),
      h: Math.abs(my - ds.y)
    }
    selectionRectRef.current = newRect
    setSelectionRect(newRect)
  }, [])

  const handlePointerUp = useCallback(async (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.releasePointerCapture(e.pointerId)
    const ds = dragStartRef.current
    const sr = selectionRectRef.current
    const cf = currentFileRef.current
    dragStartRef.current = null
    selectionRectRef.current = null
    setSelectionRect(null)
    setSelectionMode(false)

    if (!ds || !sr || !cf || !imgRef.current || !imageFrameRef.current) return
    if (sr.w < 4 || sr.h < 4) return

    const frame = imageFrameRef.current
    const img = imgRef.current
    const fw = frame.offsetWidth
    const fh = frame.offsetHeight
    const iw = img.naturalWidth
    const ih = img.naturalHeight
    if (iw === 0 || ih === 0) return

    // The image is drawn at iw*S × ih*S, centered in the frame and shifted by
    // the pan offset, where S is the real on-screen scale.
    const S = effectiveScaleRef.current
    const pan = panOffsetRef.current
    const imgLeft = (fw - iw * S) / 2 + pan.x
    const imgTop = (fh - ih * S) / 2 + pan.y

    const mapToImage = (dx: number, dy: number) => ({
      x: Math.max(0, Math.min(iw, (dx - imgLeft) / S)),
      y: Math.max(0, Math.min(ih, (dy - imgTop) / S))
    })

    const p1 = mapToImage(sr.x, sr.y)
    const p2 = mapToImage(sr.x + sr.w, sr.y + sr.h)
    const cropX = Math.round(Math.min(p1.x, p2.x))
    const cropY = Math.round(Math.min(p1.y, p2.y))
    const cropW = Math.max(1, Math.round(Math.max(p1.x, p2.x)) - cropX)
    const cropH = Math.max(1, Math.round(Math.max(p1.y, p2.y)) - cropY)

    if (cropW >= 1 && cropH >= 1) {
      if (mode === 'sort') {
        // Sort mode: the drawn region is the part worth keeping (e.g. training
        // crop). Save it to the keep folder in the original's format, then
        // reject the original — the rest of the frame is discarded.
        if (!config?.keep) { showCropFeedback('Choose a Keep folder in Settings first'); return }
        const result = await window.api.image.saveRegion({
          filePath: cf.full_path, x: cropX, y: cropY, width: cropW, height: cropH, destDir: config.keep
        })
        if (result.ok) {
          showCropFeedback('Crop saved to your Keep folder')
          reject()
        } else {
          showCropFeedback('The crop could not be saved')
        }
      } else {
        const result = await window.api.image.copyRegion({
          filePath: cf.full_path, x: cropX, y: cropY, width: cropW, height: cropH
        })
        if (result.ok) showCopyFeedback()
      }
    }
  }, [showCopyFeedback, showCropFeedback, mode, config, reject])

  // Drag-to-pan handlers (image-frame level, used only when not selecting a
  // crop region). Pointer capture keeps tracking the drag outside the frame.
  const handlePanDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const ns = naturalSizeRef.current
    const fs = frameSizeRef.current
    const S = effectiveScaleRef.current
    if (!ns) return
    if (ns.w * S - fs.w <= 0 && ns.h * S - fs.h <= 0) return // nothing to pan
    e.currentTarget.setPointerCapture(e.pointerId)
    panStartRef.current = { x: e.clientX, y: e.clientY, panX: panOffsetRef.current.x, panY: panOffsetRef.current.y }
    setIsPanning(true)
  }, [])

  const handlePanMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const st = panStartRef.current
    if (!st) return
    const ns = naturalSizeRef.current
    const fs = frameSizeRef.current
    const S = effectiveScaleRef.current
    if (!ns) return
    const ox = Math.max(0, ns.w * S - fs.w)
    const oy = Math.max(0, ns.h * S - fs.h)
    const nx = Math.max(-ox / 2, Math.min(ox / 2, st.panX + (e.clientX - st.x)))
    const ny = Math.max(-oy / 2, Math.min(oy / 2, st.panY + (e.clientY - st.y)))
    dispatch({ type: 'SET_PAN', payload: { x: nx, y: ny } })
  }, [dispatch])

  const handlePanUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!panStartRef.current) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    panStartRef.current = null
    setIsPanning(false)
  }, [])

  const handleDock = useCallback((action: string) => {
    switch (action) {
      case 'prev': dispatch({ type: 'PREVIOUS' }); break
      case 'next': dispatch({ type: 'NEXT' }); break
      case 'random': dispatch({ type: 'RANDOM' }); break
      case 'zoom_in': dispatch({ type: 'SET_ZOOM', payload: effectiveScale * 1.25 }); break
      case 'zoom_out': dispatch({ type: 'SET_ZOOM', payload: effectiveScale / 1.25 }); break
      case 'keep': keep(); break
      case 'reject': reject(); break
    }
  }, [effectiveScale, dispatch, keep, reject])

  // The native right-click menu dispatches over IPC. useFileActions' callbacks
  // are stable and read state through a ref, so registering once is safe.
  useEffect(() => {
    return window.api.app.onCanvasAction(({ type }) => {
      if (type === 'reject') reject()
      else if (type === 'delete') deletePermanent()
    })
  }, [reject, deletePermanent])

  const handleFullscreen = () => {
    if (!document.fullscreenElement) containerRef.current?.requestFullscreen()
    else document.exitFullscreen()
  }

  // Zoom, copy and crop need a picture that actually opened.
  const isImage = currentFile?.type === 'image' && failedUrl !== imageUrl
  const skipped = currentFile ? state.dispositions[currentFile.full_path] === 'skipped' : false
  const percent = `${Math.round(effectiveScale * 100)}%`
  const { kept, rejected, deleted } = state.sessionStats

  if (!currentFile) {
    const done = kept + rejected + deleted > 0
    const [title, line] = state.isLoading
      ? ['Opening the folder', '']
      : done
        ? ['That was the last one', `Kept ${kept}, rejected ${rejected}, deleted ${deleted}.`]
        : config?.src
          ? ['Nothing to show here', `There are no pictures, videos or books in ${lastPart(config.src)}.`]
          : ['Aperture', 'Look through pictures, videos and books, and keep the good ones.']
    return (
      <div className="canvas welcome" ref={containerRef} style={{ backgroundImage: `url(${observatory})` }}>
        <div className="welcome-card" role="status">
          <h2>{title}</h2>
          {line && <p>{line}</p>}
          {!state.isLoading && (
            <div className="row">
              <button className="btn primary big" onClick={() => loadFolder()}><IcFolder /> Open a folder</button>
              <button className="btn big" onClick={loadFile}><IcFile /> Open one file</button>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="canvas" ref={containerRef}>
      <div className="caption">
        <span className="name" title={currentFile.full_path}>{currentFile.filename}</span>
        {skipped && <span className="note">Skipped</span>}
        <span className="grow" />
        <span role="status" className="note on">
          {selectionMode
            ? (mode === 'sort' ? 'Draw a box around the part to keep. The original is rejected. Esc cancels.' : 'Draw a box around the part to copy. Esc cancels.')
            : cropFeedback ?? (copyFeedback ? 'Copied' : '')}
        </span>
        <span className="count">{currentIndex + 1} of {files.length}</span>
      </div>

      <div className="stage">
      {isVideo ? (
        <CinemaPlayer file={currentFile} />
      ) : isReading && config ? (
        <BookReader
          file={currentFile}
          settings={config.utilities.books}
          onSettings={next => saveBookSettings(config, next, dispatch)}
          forwardTarget={containerRef.current}
        />
      ) : isBook ? (
        <div className="image-frame" ref={imageFrameRef}>
          <div className="book-cover" title="Open in the Books tab" onClick={() => dispatch({ type: 'SET_RAIL_TAB', payload: 'books' })}>
            {coverUrl
              ? <img src={coverUrl} alt={currentFile?.filename} draggable={false} />
              : coverUrl === null
                ? <div className="book-cover-none">This book's cover can't be read. Click to try opening it.</div>
                : null}
          </div>
        </div>
      ) : (
        <div
          className="image-frame"
          ref={imageFrameRef}
          onPointerDown={!selectionMode ? handlePanDown : undefined}
          onPointerMove={!selectionMode ? handlePanMove : undefined}
          onPointerUp={!selectionMode ? handlePanUp : undefined}
          onPointerCancel={!selectionMode ? handlePanUp : undefined}
          style={imageUrl ? {
            cursor: isPanning ? 'grabbing' : (!selectionMode && isPannable ? 'grab' : 'default')
          } : undefined}
        >
          {imageUrl ? (
            <>
              <img
                ref={imgRef}
                src={displayedUrl || ''}
                alt={currentFile?.filename}
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  width: naturalSize ? naturalSize.w * effectiveScale : 'auto',
                  height: naturalSize ? naturalSize.h * effectiveScale : 'auto',
                  maxWidth: 'none',
                  maxHeight: 'none',
                  transform: `translate(-50%, -50%) translate(${panOffset.x}px, ${panOffset.y}px)`,
                  transformOrigin: 'center center',
                  visibility: displayedUrl && naturalSize ? 'visible' : 'hidden',
                  userSelect: 'none',
                  pointerEvents: 'none'
                }}
                draggable={false}
              />
              {failedUrl === imageUrl && (
                <div className="unreadable">
                  <p>Aperture can't show this file. It may be damaged, or a camera RAW format it doesn't read.</p>
                  <button className="btn" onClick={() => window.api.shell.openExternal({ filePath: currentFile.full_path })}>
                    Open in its usual app
                  </button>
                </div>
              )}
              {selectionMode && (
                <div
                  className="selection-overlay"
                  onMouseDown={(e) => e.nativeEvent.stopPropagation()}
                  onMouseUp={(e) => e.nativeEvent.stopPropagation()}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                >
                  {selectionRect && (
                    <div
                      className="selection-rect"
                      style={{
                        left: selectionRect.x,
                        top: selectionRect.y,
                        width: selectionRect.w,
                        height: selectionRect.h
                      }}
                    />
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      )}

      </div>

      <div className="dock">
        <button className="icon-btn" title="Previous" aria-label="Previous" onClick={() => handleDock('prev')}><IcPrev /></button>
        <button className="btn" onClick={() => handleDock('reject')}><IcX /> Reject</button>
        <button className="btn" onClick={() => handleDock('keep')}><IcCheck /> Keep</button>
        <button className="icon-btn" title="Next" aria-label="Next" onClick={() => handleDock('next')}><IcNext /></button>
        <i />
        <button className="icon-btn" title="Jump to a random one" aria-label="Jump to a random one" onClick={() => handleDock('random')}><IcShuffle /></button>
        {isImage && (
          <>
            <i />
            <button className="icon-btn" title="Zoom out" aria-label="Zoom out" onClick={() => handleDock('zoom_out')}><IcZoomOut /></button>
            <button
              className="zoom-readout"
              title={fitMode ? 'Show at full size' : 'Fit to the window'}
              onClick={() => dispatch(fitMode ? { type: 'SET_ZOOM', payload: 1 } : { type: 'SET_FIT' })}
            >
              {fitMode ? `Fit, ${percent}` : percent}
            </button>
            <button className="icon-btn" title="Zoom in" aria-label="Zoom in" onClick={() => handleDock('zoom_in')}><IcZoomIn /></button>
            <i />
            <button className="icon-btn" title="Copy the picture" aria-label="Copy the picture" onClick={handleCopyImage}><IcCopy /></button>
            <button
              className={`icon-btn${selectionMode ? ' on' : ''}`}
              title={mode === 'sort' ? 'Crop: keep the part you draw, reject the original' : 'Copy only the part you draw'}
              aria-label={mode === 'sort' ? 'Crop and keep' : 'Copy part of the picture'}
              aria-pressed={selectionMode}
              onClick={() => {
                setSelectionMode(v => !v)
                dragStartRef.current = null
                selectionRectRef.current = null
                setSelectionRect(null)
              }}
            >
              <IcCropSelect />
            </button>
          </>
        )}
        <i />
        <button className="icon-btn" title="Full screen" aria-label="Full screen" onClick={handleFullscreen}><IcFull /></button>
      </div>
    </div>
  )
}
