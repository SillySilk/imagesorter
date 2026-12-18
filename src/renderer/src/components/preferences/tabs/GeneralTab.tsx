import React, { useState, useEffect, useCallback } from 'react'
import { Field, Toggle, Seg } from '../forms/Field'
import { formatBytes } from '../../../utils/formatters'
import type { Config } from '../../../../../main/config'

const FILE_TYPE_OPTIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'tiff', 'bmp', 'heic', 'psd', 'psb', 'raw', 'cr2', 'nef', 'arw', 'dng']

interface Props {
  draft: Config
  onChange: (updated: Partial<Config>) => void
}

/** Files removed with the Delete key live here until explicitly emptied. */
function TrashControl() {
  const [info, setInfo] = useState<{ count: number; bytes: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const refresh = useCallback(() => {
    window.api.trash.info().then(setInfo).catch(() => setInfo(null))
  }, [])

  useEffect(() => { refresh() }, [refresh])

  const handleEmpty = useCallback(async () => {
    if (!info || info.count === 0) return
    const confirmed = await window.api.dialog.confirm({
      title: 'Empty Trash',
      message: `Permanently delete ${info.count} file${info.count === 1 ? '' : 's'} from Aperture's trash?`,
      detail: 'This cannot be undone.'
    })
    if (!confirmed) return
    setBusy(true)
    try {
      const res = await window.api.trash.empty()
      setNote(res.failed > 0
        ? `Removed ${res.count}; ${res.failed} could not be deleted (file in use).`
        : `Removed ${res.count} file${res.count === 1 ? '' : 's'}.`)
      refresh()
    } finally {
      setBusy(false)
    }
  }, [info, refresh])

  return (
    <Field label="Aperture Trash" desc="Where the Delete key sends files. Ctrl+Z restores the most recent one; nothing is removed automatically.">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontFamily: 'var(--mono)', fontSize: 10, color: 'var(--silver-3)', minWidth: 120 }}>
          {info === null
            ? 'reading…'
            : info.count === 0
              ? 'empty'
              : `${info.count} file${info.count === 1 ? '' : 's'} · ${formatBytes(info.bytes)}`}
        </span>
        <button className="btn" onClick={handleEmpty} disabled={busy || !info || info.count === 0}>
          {busy ? 'Emptying…' : 'Empty Trash'}
        </button>
      </div>
      {note && (
        <div style={{ fontFamily: 'var(--mono)', fontSize: 9, color: 'var(--text-mute)', marginTop: 5 }}>{note}</div>
      )}
    </Field>
  )
}

export default function GeneralTab({ draft, onChange }: Props) {
  const browseSrc = async () => {
    const path = await window.api.dialog.openFolder()
    if (path) onChange({ src: path })
  }
  const browseKeep = async () => {
    const path = await window.api.dialog.openFolder()
    if (path) onChange({ keep: path })
  }
  const browseReject = async () => {
    const path = await window.api.dialog.openFolder()
    if (path) onChange({ reject: path })
  }

  const toggleFileType = (ext: string) => {
    const current = draft.options.file_types || []
    const next = current.includes(ext) ? current.filter(e => e !== ext) : [...current, ext]
    onChange({ options: { ...draft.options, file_types: next } })
  }

  return (
    <div>
      <div className="section-title">General <em>settings</em></div>
      <div className="section-sub">Library · Source & destination paths</div>

      <Field label="Source Folder" desc="Folder to scan for images">
        <div className="input-with-btn">
          <input className="input" value={draft.src} onChange={e => onChange({ src: e.target.value })} placeholder="/path/to/source" />
          <button className="btn" onClick={browseSrc}>Browse</button>
        </div>
      </Field>

      <Field label="Keep Folder" desc="Where kept images are moved">
        <div className="input-with-btn">
          <input className="input" value={draft.keep} onChange={e => onChange({ keep: e.target.value })} placeholder="/path/to/keep" />
          <button className="btn" onClick={browseKeep}>Browse</button>
        </div>
      </Field>

      <Field label="Reject Folder" desc="Where rejected images go (empty = delete)">
        <div className="input-with-btn">
          <input className="input" value={draft.reject || ''} onChange={e => onChange({ reject: e.target.value })} placeholder="empty = files are deleted" />
          <button className="btn" onClick={browseReject}>Browse</button>
        </div>
      </Field>

      <Field label="Default App Mode">
        <Seg
          options={[{ value: 'sort', label: 'Sort' }, { value: 'view', label: 'View' }, { value: 'last', label: 'Last Used' }]}
          value={draft.app_mode}
          onChange={v => onChange({ app_mode: v as Config['app_mode'] })}
        />
      </Field>

      <Field label="Recursive Loading" desc="Include subfolders when scanning">
        <Toggle value={draft.options.recursive_loading} onChange={v => onChange({ options: { ...draft.options, recursive_loading: v } })} />
      </Field>

      <Field label="Show books & PDFs in folders" desc="EPUB, PDF and other ebooks appear in the queue as covers. Off hides them while culling; opening a book directly still works.">
        <Toggle value={draft.options.show_books} onChange={v => onChange({ options: { ...draft.options, show_books: v } })} />
      </Field>

      <Field label="File Types" desc="Extensions to include when scanning">
        <div className="chipset">
          {FILE_TYPE_OPTIONS.map(ext => (
            <span
              key={ext}
              className={`chip-tag${draft.options.file_types?.includes(ext) ? ' on' : ''}`}
              onClick={() => toggleFileType(ext)}
            >
              {ext}
            </span>
          ))}
        </div>
      </Field>

      <Field label="Auto-advance" desc="Go to next image after keep or reject">
        <Toggle value={draft.options.auto_advance} onChange={v => onChange({ options: { ...draft.options, auto_advance: v } })} />
      </Field>

      <Field label="Confirm Before Delete" desc="Ask first on 'Delete Permanently'. The Delete key is unaffected — it moves files to Aperture's trash and never prompts.">
        <Toggle value={draft.options.confirm_delete} onChange={v => onChange({ options: { ...draft.options, confirm_delete: v } })} />
      </Field>

      <Field label="Replace Same-Named Files" desc="Overwrite when a file of the same name exists at the destination (off = keep both, appends _1, _2…)">
        <Toggle value={draft.options.overwrite_existing} onChange={v => onChange({ options: { ...draft.options, overwrite_existing: v } })} />
      </Field>

      <TrashControl />
    </div>
  )
}
