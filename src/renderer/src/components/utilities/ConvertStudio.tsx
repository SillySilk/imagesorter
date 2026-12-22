import React, { useState, useEffect, useCallback, useRef } from 'react'
import { useApp } from '../../context/AppContext'
import { Seg, Toggle, Slider, Select } from '../preferences/forms/Field'
import { ToolHead, Row, SourceCard, SaveTo, SavedNote, ErrorNote, Failures, Busy } from './parts'
import { plural } from '../../utils/formatters'

interface Props {
  onBack: () => void
}

type Format = 'jpeg' | 'png' | 'webp' | 'avif' | 'tiff'
type ResizeMode = 'none' | 'long' | 'pct'
type Status = 'idle' | 'processing' | 'done' | 'error'

const FORMATS: { v: Format; label: string; lossless?: boolean }[] = [
  { v: 'jpeg', label: 'JPEG' },
  { v: 'png',  label: 'PNG (no quality loss)', lossless: true },
  { v: 'webp', label: 'WebP' },
  { v: 'avif', label: 'AVIF' },
  { v: 'tiff', label: 'TIFF' }
]

const EXT: Record<Format, string> = {
  jpeg: '.jpg', png: '.png', webp: '.webp', avif: '.avif', tiff: '.tif'
}

interface BatchProgress {
  done: number
  total: number
  failed: { filename: string; error: string }[]
  cancelled: boolean
}

export default function ConvertStudio({ onBack }: Props) {
  const { state, dispatch } = useApp()
  const currentFile = state.files[state.currentIndex] || null
  const saved = state.config?.utilities?.convert

  // Don't trust the saved value — a config written before the format names were
  // normalised would otherwise select an option that doesn't exist.
  const savedFormat = saved?.format?.toLowerCase() as Format | undefined
  const [format, setFormat] = useState<Format>(
    savedFormat && FORMATS.some(f => f.v === savedFormat) ? savedFormat : 'jpeg'
  )
  const [quality, setQuality] = useState<number>(saved?.quality ?? 92)
  const savedResize = saved?.resize as ResizeMode | undefined
  const [resizeMode, setResizeMode] = useState<ResizeMode>(
    savedResize === 'long' || savedResize === 'pct' ? savedResize : 'none'
  )
  const [longEdge, setLongEdge] = useState(2048)
  const [pct, setPct] = useState(50)
  const [stripMetadata, setStripMetadata] = useState<boolean>(saved?.strip_metadata ?? false)
  const [mirrorFolders, setMirrorFolders] = useState<boolean>(saved?.mirror_folders ?? false)
  const [outputDir, setOutputDir] = useState<'source' | string>('source')

  const [status, setStatus] = useState<Status>('idle')
  const [resultPath, setResultPath] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [dimensions, setDimensions] = useState<{ w: number; h: number } | null>(null)
  const [batch, setBatch] = useState<BatchProgress | null>(null)
  const cancelRef = useRef(false)
  // Authoritative in-flight guard. `status` can't serve as one: the dimensions
  // effect below resets it whenever the displayed image changes, and a single
  // scroll over the canvas does that (the panel sits beside a live canvas), so
  // the buttons would re-enable mid-conversion and a second run could race the
  // first onto the same output path.
  const runningRef = useRef(false)
  const stateRef = useRef(state)
  stateRef.current = state

  const imageFiles = state.files.filter(f => f.type === 'image')
  const isLossless = format === 'png'
  const isBatching = batch !== null && batch.done < batch.total && !batch.cancelled

  // Dimensions of the current image — cancelled flag prevents stale-closure races
  useEffect(() => {
    let cancelled = false
    setDimensions(null)
    // Leave run state alone while a conversion is actually running, or this
    // would clear the in-flight guard and re-enable the buttons underneath it.
    if (!runningRef.current) {
      setStatus('idle')
      setResultPath(null)
      setErrorMsg(null)
    }
    if (!currentFile || currentFile.type !== 'image') return
    window.api.image.metadata({ filePath: currentFile.full_path })
      .then(m => {
        if (cancelled) return
        setDimensions(m.width && m.height ? { w: m.width, h: m.height } : { w: 0, h: 0 })
      })
      .catch(() => { if (!cancelled) setDimensions({ w: 0, h: 0 }) })
    return () => { cancelled = true }
  }, [currentFile?.full_path])

  const buildResize = useCallback(() => {
    if (resizeMode === 'long') return { mode: 'long' as const, px: longEdge }
    if (resizeMode === 'pct') return { mode: 'pct' as const, pct }
    return { mode: 'none' as const }
  }, [resizeMode, longEdge, pct])

  /** Persist the current settings so they're the defaults next time. */
  const persistSettings = useCallback(async () => {
    // Read the LATEST config, not the one captured when the run started. A long
    // batch easily outlives a Preferences save or a folder change, and writing
    // back a stale whole-config snapshot silently reverts them on disk —
    // ConfigManager.save is a wholesale overwrite with no merge.
    const config = stateRef.current.config
    if (!config) return
    const updated = {
      ...config,
      utilities: {
        ...config.utilities,
        convert: {
          ...config.utilities.convert,
          format,
          quality,
          resize: resizeMode,
          strip_metadata: stripMetadata,
          mirror_folders: mirrorFolders
        }
      }
    }
    await window.api.config.save(updated)
    // UPDATE_CONFIG, not SET_CONFIG: the latter recomputes the active mode from
    // app_mode, so merely converting an image would snap a user who had
    // switched to View back into Sort — where left-click is 'keep'.
    dispatch({ type: 'UPDATE_CONFIG', payload: updated })
  }, [format, quality, resizeMode, stripMetadata, mirrorFolders, dispatch])

  const handlePickDir = useCallback(async () => {
    const dir = await window.api.dialog.openFolder()
    if (dir) setOutputDir(dir)
  }, [])

  const handleRun = useCallback(async () => {
    if (!currentFile || runningRef.current) return
    runningRef.current = true
    setStatus('processing')
    setResultPath(null)
    setErrorMsg(null)
    setBatch(null)
    try {
      const result = await window.api.convert.process({
        filePath: currentFile.full_path,
        format,
        quality,
        resize: buildResize(),
        stripMetadata,
        destDir: outputDir === 'source' ? null : outputDir,
        mirrorFrom: null
      })
      if (result.ok && result.outputPath) {
        setResultPath(result.outputPath)
        setStatus('done')
        persistSettings()
      } else {
        setErrorMsg(result.error || 'Unknown error')
        setStatus('error')
      }
    } catch (e: unknown) {
      setErrorMsg(String(e))
      setStatus('error')
    } finally {
      runningRef.current = false
    }
  }, [currentFile, format, quality, buildResize, stripMetadata, outputDir, persistSettings])

  const handleBatch = useCallback(async () => {
    if (imageFiles.length === 0 || runningRef.current) return
    runningRef.current = true
    cancelRef.current = false
    setStatus('processing')
    setResultPath(null)
    setErrorMsg(null)

    const total = imageFiles.length
    const failed: BatchProgress['failed'] = []
    setBatch({ done: 0, total, failed: [], cancelled: false })

    // Sequential on purpose: sharp is already multi-threaded per image, and a
    // parallel fan-out over a few thousand files would thrash memory.
    const destDir = outputDir === 'source' ? null : outputDir
    const mirrorFrom = destDir && mirrorFolders ? (stateRef.current.config?.src || null) : null
    const resize = buildResize()

    try {
      for (let i = 0; i < total; i++) {
        if (cancelRef.current) {
          setBatch({ done: i, total, failed: [...failed], cancelled: true })
          setStatus('idle')
          return
        }
        const f = imageFiles[i]
        // A single file failing must not abort the run — collect and continue.
        try {
          const res = await window.api.convert.process({
            filePath: f.full_path, format, quality, resize, stripMetadata, destDir, mirrorFrom
          })
          if (!res.ok) failed.push({ filename: f.filename, error: res.error || 'Unknown error' })
        } catch (e: unknown) {
          failed.push({ filename: f.filename, error: String(e) })
        }
        setBatch({ done: i + 1, total, failed: [...failed], cancelled: false })
      }

      setStatus(failed.length === total ? 'error' : 'done')
      if (failed.length === total) setErrorMsg('None of the pictures could be converted.')
      persistSettings()
    } finally {
      // Also runs on the cancel `return` above, releasing the guard.
      runningRef.current = false
    }
  }, [imageFiles, format, quality, buildResize, stripMetadata, outputDir, mirrorFolders, persistSettings])

  const canRun = !!currentFile && currentFile.type === 'image' && status !== 'processing' && !!dimensions && dimensions.w > 0

  const outputName = currentFile
    ? currentFile.filename.replace(/\.[^.]+$/, '') + EXT[format]
    : null

  const previewDims = (() => {
    if (!dimensions || dimensions.w === 0) return null
    if (resizeMode === 'long' && longEdge > 0) {
      const scale = Math.min(longEdge / Math.max(dimensions.w, dimensions.h), 1)
      return { w: Math.round(dimensions.w * scale), h: Math.round(dimensions.h * scale) }
    }
    if (resizeMode === 'pct' && pct > 0) {
      return { w: Math.max(1, Math.round(dimensions.w * pct / 100)), h: Math.max(1, Math.round(dimensions.h * pct / 100)) }
    }
    return { w: dimensions.w, h: dimensions.h }
  })()

  return (
    <div className="tool">
      <ToolHead onBack={onBack} title="Convert" />

      <SourceCard file={currentFile} dimensions={dimensions} after={previewDims} />

      <Row label="Save as">
        <Select value={format} onChange={v => setFormat(v as Format)} options={FORMATS.map(f => ({ value: f.v, label: f.label }))} />
      </Row>

      {/* Quality is meaningless for PNG, which is lossless */}
      {!isLossless && (
        <Row label="Quality">
          <Slider min={1} max={100} value={quality} onChange={setQuality} name="Quality" />
        </Row>
      )}

      <Row label="Size">
        <Seg
          value={resizeMode}
          onChange={v => setResizeMode(v as ResizeMode)}
          options={[{ value: 'none', label: 'Same' }, { value: 'long', label: 'Longest side' }, { value: 'pct', label: 'Percent' }]}
        />
        {resizeMode === 'long' && (
          <div className="row">
            <input
              className="input number" type="number" min={1} max={20000} value={longEdge} aria-label="Longest side in pixels"
              onChange={e => setLongEdge(Math.max(1, Number(e.target.value) || 1))}
            />
            <span className="quiet">pixels, never enlarged</span>
          </div>
        )}
        {resizeMode === 'pct' && <Slider min={1} max={200} value={pct} onChange={setPct} suffix="%" name="Percent" />}
      </Row>

      <div className="switch-row">
        <span id="strip">Remove camera and location info</span>
        <Toggle value={stripMetadata} onChange={setStripMetadata} labelledBy="strip" />
      </div>

      <SaveTo dir={outputDir} onPick={handlePickDir} onClear={() => setOutputDir('source')} name={outputName} />
      {outputDir !== 'source' && (
        <div className="switch-row">
          <span id="mirror">Keep the same subfolders</span>
          <Toggle value={mirrorFolders} onChange={setMirrorFolders} labelledBy="mirror" />
        </div>
      )}
      <p className="quiet">Your originals are never replaced. If a name is taken, a number is added.</p>

      {isBatching ? (
        <div className="progress">
          <div className="bar"><div style={{ width: `${(batch!.done / batch!.total) * 100}%` }} /></div>
          <div className="row">
            <span className="grow" role="status">{batch!.done} of {batch!.total} done</span>
            <button className="btn small" onClick={() => { cancelRef.current = true }}>Stop</button>
          </div>
        </div>
      ) : (
        <div className="stack">
          <button className="btn primary" onClick={handleRun} disabled={!canRun}>
            {status === 'processing' && !batch ? <Busy>Converting</Busy> : 'Convert this picture'}
          </button>
          <button className="btn" onClick={handleBatch} disabled={imageFiles.length === 0 || status === 'processing'}>
            Convert all {plural(imageFiles.length, 'picture')} in the folder
          </button>
        </div>
      )}

      {status === 'done' && resultPath && <SavedNote path={resultPath} />}

      {batch && !isBatching && (
        <div className={`note-box${batch.failed.length ? ' bad' : ''}`} role="status">
          <b>{batch.cancelled ? 'Stopped' : 'Finished'}</b>
          <p>
            {plural(batch.done - batch.failed.length, 'picture')} converted
            {batch.failed.length > 0 && `, ${batch.failed.length} failed`}
            {batch.cancelled && `, ${batch.total - batch.done} not started`}
          </p>
          <Failures items={batch.failed} />
        </div>
      )}

      {status === 'error' && errorMsg && <ErrorNote title="Not converted">{errorMsg}</ErrorNote>}
    </div>
  )
}
