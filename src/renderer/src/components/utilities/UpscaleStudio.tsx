import React, { useState, useEffect, useCallback } from 'react'
import { useApp } from '../../context/AppContext'
import { Seg, Select } from '../preferences/forms/Field'
import { ToolHead, Row, SourceCard, SaveTo, SavedNote, ErrorNote, Busy } from './parts'

interface Props {
  onBack: () => void
}

type Kernel = 'lanczos3' | 'mitchell' | 'cubic'
type OutputFormat = 'source' | 'png' | 'jpeg'
type Status = 'idle' | 'processing' | 'done' | 'error'

const KERNELS: { value: Kernel; label: string }[] = [
  { value: 'lanczos3', label: 'Sharp, best for photos' },
  { value: 'mitchell', label: 'Balanced, a little softer' },
  { value: 'cubic', label: 'Smooth, best for drawings' }
]

const FORMATS: { value: OutputFormat; label: string }[] = [
  { value: 'source', label: 'Same as the original' },
  { value: 'png', label: 'PNG (no quality loss)' },
  { value: 'jpeg', label: 'JPEG' }
]

export default function UpscaleStudio({ onBack }: Props) {
  const { state } = useApp()
  const currentFile = state.files[state.currentIndex] || null

  const [scale, setScale] = useState<2 | 3 | 4>(2)
  const [kernel, setKernel] = useState<Kernel>('lanczos3')
  const [outputFormat, setOutputFormat] = useState<OutputFormat>('source')
  const [outputDir, setOutputDir] = useState<'source' | string>('source')
  const [status, setStatus] = useState<Status>('idle')
  const [resultPath, setResultPath] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [dimensions, setDimensions] = useState<{ w: number; h: number } | null>(null)

  // Load dimensions of current image — cancelled flag prevents stale-closure races
  useEffect(() => {
    let cancelled = false
    setDimensions(null)
    setStatus('idle')
    setResultPath(null)
    setErrorMsg(null)
    if (!currentFile || currentFile.type !== 'image') return
    window.api.image.metadata({ filePath: currentFile.full_path })
      .then(m => {
        if (cancelled) return
        if (!m.width || !m.height) {
          setDimensions({ w: 0, h: 0 })
        } else {
          setDimensions({ w: m.width, h: m.height })
        }
      })
      .catch(() => { if (!cancelled) setDimensions({ w: 0, h: 0 }) })
    return () => { cancelled = true }
  }, [currentFile?.full_path])

  const handlePickDir = useCallback(async () => {
    const dir = await window.api.dialog.openFolder()
    if (dir) setOutputDir(dir)
  }, [])

  const handleRun = useCallback(async () => {
    if (!currentFile) return
    setStatus('processing')
    setResultPath(null)
    setErrorMsg(null)
    try {
      const destDir = outputDir === 'source' ? null : outputDir
      const result = await window.api.upscale.process({
        filePath: currentFile.full_path,
        scale,
        kernel,
        outputFormat,
        destDir
      })
      if (result.ok && result.outputPath) {
        setResultPath(result.outputPath)
        setStatus('done')
      } else {
        setErrorMsg(result.error || 'Unknown error')
        setStatus('error')
      }
    } catch (e: unknown) {
      setErrorMsg(String(e))
      setStatus('error')
    }
  }, [currentFile, scale, kernel, outputFormat, outputDir])

  const canRun = !!currentFile && currentFile.type === 'image' && status !== 'processing' && !!dimensions && dimensions.w > 0
  const after = dimensions ? { w: dimensions.w * scale, h: dimensions.h * scale } : null

  const outputFileName = resultPath
    ? resultPath.split(/[\\/]/).pop()
    : currentFile && dimensions
      ? (() => {
          const parts = currentFile.filename.split('.')
          const ext = parts.length > 1 ? '.' + (outputFormat === 'png' ? 'png' : outputFormat === 'jpeg' ? 'jpg' : parts[parts.length - 1]) : ''
          return parts.slice(0, -1).join('.') + `_${scale}x` + ext
        })()
      : null

  return (
    <div className="tool">
      <ToolHead onBack={onBack} title="Enlarge" />

      <SourceCard file={currentFile} dimensions={dimensions} after={after} />

      <Row label="How much bigger">
        <Seg
          value={String(scale)}
          onChange={v => setScale(Number(v) as 2 | 3 | 4)}
          options={[{ value: '2', label: '2 times' }, { value: '3', label: '3 times' }, { value: '4', label: '4 times' }]}
        />
      </Row>
      <Row label="Style">
        <Select value={kernel} onChange={v => setKernel(v as Kernel)} options={KERNELS} />
      </Row>
      <Row label="Save as">
        <Select value={outputFormat} onChange={v => setOutputFormat(v as OutputFormat)} options={FORMATS} />
      </Row>
      <SaveTo dir={outputDir} onPick={handlePickDir} onClear={() => setOutputDir('source')} name={resultPath ? null : outputFileName ?? null} />

      <div className="stack">
        <button className="btn primary" onClick={handleRun} disabled={!canRun}>
          {status === 'processing' ? <Busy>Enlarging</Busy> : `Enlarge ${scale} times`}
        </button>
      </div>

      {status === 'done' && resultPath && <SavedNote path={resultPath} />}
      {status === 'error' && <ErrorNote title="Not enlarged">{errorMsg}</ErrorNote>}
    </div>
  )
}
