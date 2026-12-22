import React, { useState, useCallback, useMemo, useRef } from 'react'
import { useApp, type FileInfo } from '../../context/AppContext'
import { Slider, Select } from '../preferences/forms/Field'
import { ToolHead, Row, ErrorNote, Failures, Busy } from './parts'
import { plural } from '../../utils/formatters'
import { buildRenamePlan } from '../../utils/renamePattern'

interface Props {
  onBack: () => void
}

type Status = 'idle' | 'processing' | 'done' | 'error'
type Format = 'jpeg' | 'png' | 'webp' | 'avif' | 'tiff'

/** One completed rename, kept so Revert can put it back. `trashId` is only
 * set when this entry also converted format — the original went to Trash
 * rather than being renamed in place, so reverting it needs a restore, not
 * just a path swap. */
interface Applied { from: FileInfo; to: FileInfo; trashId?: string }

const PREVIEW_ROWS = 6

const FORMATS: { v: Format; label: string }[] = [
  { v: 'jpeg', label: 'JPEG' },
  { v: 'png', label: 'PNG (no quality loss)' },
  { v: 'webp', label: 'WebP' },
  { v: 'avif', label: 'AVIF' },
  { v: 'tiff', label: 'TIFF' }
]

const CONVERT_EXT: Record<Format, string> = {
  jpeg: '.jpg', png: '.png', webp: '.webp', avif: '.avif', tiff: '.tif'
}

const baseName = (p: string): string => p.split(/[\\/]/).pop() ?? p

/** Swap the final segment of a path, keeping whatever separator it uses. */
const withName = (p: string, name: string): string => {
  const cut = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/'))
  return cut >= 0 ? p.slice(0, cut + 1) + name : name
}

export default function BatchRenameStudio({ onBack }: Props) {
  const { state, dispatch } = useApp()
  const files = state.files

  const [pattern, setPattern] = useState('')
  const [start, setStart] = useState(1)
  const [convertTo, setConvertTo] = useState<'keep' | Format>('keep')
  const [quality, setQuality] = useState(92)
  const [status, setStatus] = useState<Status>('idle')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [conflicts, setConflicts] = useState<string[]>([])
  const [convertFailed, setConvertFailed] = useState<{ filename: string; error: string }[]>([])
  const [applied, setApplied] = useState<Applied[]>([])
  const [doneCount, setDoneCount] = useState(0)
  // Same in-flight guard the other studios use — `status` alone isn't
  // trustworthy while the panel sits beside a live canvas.
  const runningRef = useRef(false)
  const stateRef = useRef(state)
  stateRef.current = state

  const forceExt = convertTo === 'keep' ? undefined : CONVERT_EXT[convertTo]
  const plan = useMemo(() => buildRenamePlan(files, pattern, start, forceExt), [files, pattern, start, forceExt])

  // Revert is only offered for renamed files still in the queue. Anything
  // culled since would fail the rename anyway, so filter rather than refuse.
  const revertable = useMemo(() => {
    const present = new Set(files.map(f => f.full_path))
    return applied.filter(a => present.has(a.to.full_path))
  }, [applied, files])

  const run = useCallback(async (pairs: { src: string; dest: string }[], nextFiles: Map<string, FileInfo>, onOk: (renamed: { src: string; dest: string }[]) => void) => {
    if (runningRef.current) return
    runningRef.current = true
    setStatus('processing')
    setErrorMsg(null)
    setConflicts([])
    try {
      const res = await window.api.file.batchRename({ pairs })
      if (!res.ok) {
        setErrorMsg(res.error)
        setConflicts(res.conflicts ?? [])
        setStatus('error')
        return
      }
      // Only what the main process actually renamed drives the state update —
      // it drops no-op pairs, and the reducer must see the same set.
      const updates = res.renamed
        .map(r => ({ from: r.src, to: nextFiles.get(r.src) }))
        .filter((u): u is { from: string; to: FileInfo } => !!u.to)
      dispatch({ type: 'RENAME_FILES', payload: updates })
      onOk(res.renamed)
      setStatus('done')
    } catch (e: unknown) {
      setErrorMsg(String(e))
      setStatus('error')
    } finally {
      runningRef.current = false
    }
  }, [dispatch])

  const handleRename = useCallback(async () => {
    if (!plan.ok || files.length === 0) return
    const byPath = new Map(files.map(f => [f.full_path, f]))

    // Plain rename, no format change: unchanged fast path.
    if (convertTo === 'keep') {
      const next = new Map<string, FileInfo>()
      for (const p of plan.pairs) {
        const f = byPath.get(p.src)
        if (!f) continue
        next.set(p.src, { ...f, filename: p.newName, full_path: p.dest, relative_path: withName(f.relative_path, p.newName) })
      }
      await run(
        plan.pairs.map(({ src, dest }) => ({ src, dest })),
        next,
        renamed => {
          setDoneCount(renamed.length)
          setApplied(renamed.map(r => ({ from: byPath.get(r.src)!, to: next.get(r.src)! })))
        }
      )
      return
    }

    // Converting too: files already in the target format just need a plain
    // rename (no re-encode, no quality loss). Everything else is re-encoded
    // straight to its final name, and its original moves to Trash.
    if (runningRef.current) return
    runningRef.current = true
    setStatus('processing')
    setErrorMsg(null)
    setConflicts([])
    setConvertFailed([])

    const targetExt = CONVERT_EXT[convertTo]
    const plainPairs: { src: string; dest: string }[] = []
    const convertJobs: { src: string; dest: string }[] = []
    for (const p of plan.pairs) {
      const f = byPath.get(p.src)
      if (!f) continue
      const srcExt = (p.oldName.match(/\.[^.]+$/)?.[0] ?? '').toLowerCase()
      if (f.type === 'video' || srcExt === targetExt) plainPairs.push({ src: p.src, dest: p.dest })
      else convertJobs.push({ src: p.src, dest: p.dest })
    }

    try {
      const appliedEntries: Applied[] = []

      if (plainPairs.length > 0) {
        const res = await window.api.file.batchRename({ pairs: plainPairs })
        if (!res.ok) {
          setErrorMsg(res.error)
          setConflicts(res.conflicts ?? [])
          setStatus('error')
          return
        }
        for (const r of res.renamed) {
          const f = byPath.get(r.src)
          if (!f) continue
          appliedEntries.push({
            from: f,
            to: { ...f, filename: baseName(r.dest), full_path: r.dest, relative_path: withName(f.relative_path, baseName(r.dest)) }
          })
        }
      }

      let convertErrors: { filename: string; error: string }[] = []
      if (convertJobs.length > 0) {
        const res = await window.api.convert.renameConvert({ jobs: convertJobs, format: convertTo, quality })
        for (const s of res.succeeded) {
          const f = byPath.get(s.src)
          if (!f) continue
          appliedEntries.push({
            from: f,
            to: { ...f, filename: baseName(s.dest), full_path: s.dest, relative_path: withName(f.relative_path, baseName(s.dest)) },
            trashId: s.trashId
          })
        }
        convertErrors = res.failed.map(x => ({ filename: byPath.get(x.src)?.filename ?? baseName(x.src), error: x.error }))
      }

      dispatch({ type: 'RENAME_FILES', payload: appliedEntries.map(e => ({ from: e.from.full_path, to: e.to })) })
      setApplied(appliedEntries)
      setDoneCount(appliedEntries.length)
      setConvertFailed(convertErrors)

      if (appliedEntries.length > 0) {
        setStatus('done')
      } else {
        setErrorMsg(convertErrors.length > 0 ? 'None of the pictures could be converted.' : 'Nothing to rename.')
        setStatus('error')
      }
    } catch (e: unknown) {
      setErrorMsg(String(e))
      setStatus('error')
    } finally {
      runningRef.current = false
    }
  }, [plan, files, run, convertTo, quality, dispatch])

  const handleRevert = useCallback(async () => {
    if (revertable.length === 0 || runningRef.current) return
    const plain = revertable.filter(a => !a.trashId)
    const converted = revertable.filter(a => a.trashId)

    // Pure rename revert only: unchanged fast path.
    if (converted.length === 0) {
      const back = new Map(plain.map(a => [a.to.full_path, a.from]))
      await run(
        plain.map(a => ({ src: a.to.full_path, dest: a.from.full_path })),
        back,
        renamed => {
          setDoneCount(renamed.length)
          setApplied([])
        }
      )
      return
    }

    runningRef.current = true
    setStatus('processing')
    setErrorMsg(null)
    try {
      let count = 0

      if (plain.length > 0) {
        const back = new Map(plain.map(a => [a.to.full_path, a.from]))
        const res = await window.api.file.batchRename({ pairs: plain.map(a => ({ src: a.to.full_path, dest: a.from.full_path })) })
        if (res.ok) {
          const updates = res.renamed
            .map(r => ({ from: r.src, to: back.get(r.src) }))
            .filter((u): u is { from: string; to: FileInfo } => !!u.to)
          dispatch({ type: 'RENAME_FILES', payload: updates })
          count += updates.length
        }
      }

      // Restore first, delete the converted duplicate only once the original
      // is confirmed safely back — never the other way round.
      for (const a of converted) {
        const restoreRes = await window.api.file.restore({ trashId: a.trashId! })
        if (!restoreRes.ok || !restoreRes.restoredPath) continue
        await window.api.file.delete({ filePath: a.to.full_path })
        dispatch({
          type: 'RENAME_FILES',
          payload: [{ from: a.to.full_path, to: { ...a.from, full_path: restoreRes.restoredPath, filename: baseName(restoreRes.restoredPath) } }]
        })
        count++
      }

      setDoneCount(count)
      setApplied([])
      if (count > 0) {
        setStatus('done')
      } else {
        setErrorMsg('Nothing to revert.')
        setStatus('error')
      }
    } finally {
      runningRef.current = false
    }
  }, [revertable, run, dispatch])

  const canRun = plan.ok && files.length > 0 && status !== 'processing'
  const previewPairs = plan.ok ? plan.pairs.slice(0, PREVIEW_ROWS) : []
  const hidden = plan.ok ? plan.pairs.length - previewPairs.length : 0

  return (
    <div className="tool">
      <ToolHead onBack={onBack} title="Rename" />

      <Row label="New name">
        <input
          className="input"
          value={pattern}
          placeholder="Vacation_###"
          aria-label="New name"
          spellCheck={false}
          onChange={e => setPattern(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && canRun) handleRename() }}
        />
        {pattern && !plan.ok
          ? <p className="trouble">{plan.error}</p>
          : <p className="quiet">Each # is one digit, so ### counts 001, 002, 003.</p>}
      </Row>

      <Row label="Start counting at">
        <input
          className="input number"
          type="number"
          min={0}
          step={1}
          value={start}
          aria-label="Start counting at"
          onChange={e => setStart(e.target.value === '' ? NaN : Number(e.target.value))}
        />
      </Row>

      <Row label="Change the format too">
        <Select
          value={convertTo}
          onChange={v => setConvertTo(v as 'keep' | Format)}
          options={[{ value: 'keep', label: 'No, only rename' }, ...FORMATS.map(f => ({ value: f.v, label: f.label }))]}
        />
        {convertTo !== 'keep' && <p className="quiet">The originals go to Aperture's trash. Videos are only renamed.</p>}
      </Row>
      {convertTo !== 'keep' && convertTo !== 'png' && (
        <Row label="Quality"><Slider min={1} max={100} value={quality} onChange={setQuality} name="Quality" /></Row>
      )}

      {plan.ok && previewPairs.length > 0 && (
        <Row label="What changes">
          <ul className="rename-list">
            {previewPairs.map(p => (
              <li key={p.src}>
                <span title={p.oldName}>{p.oldName}</span>
                <b title={p.newName}>{p.newName}</b>
              </li>
            ))}
          </ul>
          {hidden > 0 && <p className="quiet">and {hidden} more</p>}
        </Row>
      )}

      <div className="stack">
        <button className="btn primary" onClick={handleRename} disabled={!canRun}>
          {status === 'processing'
            ? <Busy>{convertTo === 'keep' ? 'Renaming' : 'Renaming and converting'}</Busy>
            : files.length === 0
              ? 'Open a folder first'
              : `Rename ${convertTo === 'keep' ? '' : 'and convert '}${plural(files.length, 'file')}`}
        </button>
        {revertable.length > 0 && status !== 'processing' && (
          <button className="btn" onClick={handleRevert}>Put {plural(revertable.length, 'old name')} back</button>
        )}
      </div>

      {status === 'done' && (
        <div className={`note-box${convertFailed.length ? ' bad' : ''}`} role="status">
          <b>Renamed {plural(doneCount, 'file')}</b>
          {convertFailed.length > 0 && <p>{convertFailed.length} could not be converted:</p>}
          <Failures items={convertFailed} />
        </div>
      )}

      {status === 'error' && errorMsg && (
        <ErrorNote title="Nothing renamed">
          {errorMsg}
          {conflicts.length > 0 && (
            <>
              <br />
              {conflicts.slice(0, 5).map(baseName).join(', ')}{conflicts.length > 5 ? ` and ${conflicts.length - 5} more` : ''}
              <br />
              Change the name or the starting number and try again.
            </>
          )}
          <Failures items={convertFailed} />
        </ErrorNote>
      )}
    </div>
  )
}
