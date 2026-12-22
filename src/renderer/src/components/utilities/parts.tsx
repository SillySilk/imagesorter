import React, { ReactNode } from 'react'
import type { FileInfo } from '../../context/AppContext'
import { IcBack, IcX } from '../Icons'
import { lastPart } from '../../utils/formatters'

/** Pieces every tool in the Tools panel is built from. */

export function ToolHead({ onBack, title }: { onBack: () => void; title: string }) {
  return (
    <header className="tool-head">
      <button className="icon-btn" onClick={onBack} title="All tools" aria-label="All tools"><IcBack /></button>
      <h2>{title}</h2>
    </header>
  )
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="tool-row" role="group" aria-label={label}>
      <div className="label">{label}</div>
      {children}
    </div>
  )
}

export function Busy({ children }: { children: ReactNode }) {
  return <><span className="spinner" /> {children}</>
}

type Size = { w: number; h: number }

export function SourceCard({ file, dimensions, after }: { file: FileInfo | null; dimensions: Size | null; after: Size | null }) {
  if (!file) return <p className="quiet">Open a picture first.</p>
  if (file.type !== 'image') return <p className="quiet">This works on pictures. The file open now is a {file.type}.</p>
  if (!dimensions) return <p className="quiet">Reading the picture</p>
  if (dimensions.w === 0) return <p className="trouble">This picture's size can't be read, so it can't be used here.</p>
  const changed = after && (after.w !== dimensions.w || after.h !== dimensions.h)
  return (
    <p className="source">
      {dimensions.w} × {dimensions.h}
      {changed && <> becomes <b>{after.w} × {after.h}</b></>}
    </p>
  )
}

export function SaveTo({ dir, onPick, onClear, name }: { dir: string; onPick: () => void; onClear: () => void; name: string | null }) {
  const own = dir !== 'source'
  return (
    <Row label="Save in">
      <div className="row">
        <span className="path grow" title={own ? dir : undefined}>{own ? dir : 'The same folder'}</span>
        {own && <button className="icon-btn" onClick={onClear} title="Use the same folder" aria-label="Use the same folder"><IcX /></button>}
        <button className="btn small" onClick={onPick}>Change</button>
      </div>
      {name && <p className="quiet wrap">As {name}</p>}
    </Row>
  )
}

export function SavedNote({ path }: { path: string }) {
  return (
    <div className="note-box" role="status">
      <b>Saved</b>
      <p className="wrap">{lastPart(path)}</p>
      <button className="btn small" onClick={() => window.api.shell.showInExplorer({ filePath: path })}>Show in Explorer</button>
    </div>
  )
}

export function ErrorNote({ title, children }: { title: string; children: ReactNode }) {
  return <div className="note-box bad" role="alert"><b>{title}</b><div className="wrap">{children}</div></div>
}

export function Failures({ items }: { items: { filename: string; error: string }[] }) {
  if (items.length === 0) return null
  return <ul className="failures">{items.map(f => <li key={f.filename}><b>{f.filename}</b> {f.error}</li>)}</ul>
}
