import React, { useState, useEffect, useCallback } from 'react'
import { Field, Toggle, Seg } from '../forms/Field'
import { formatBytes, plural } from '../../../utils/formatters'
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
    <Field label="Trash" desc="The Delete key puts files here. Nothing leaves until you empty it.">
      <div className="row">
        <span className="grow">
          {info === null ? 'Checking' : info.count === 0 ? 'Empty' : `${plural(info.count, 'file')}, ${formatBytes(info.bytes)}`}
        </span>
        <button className="btn" onClick={handleEmpty} disabled={busy || !info || info.count === 0}>
          {busy ? 'Emptying' : 'Empty the trash'}
        </button>
      </div>
      {note && <p className="quiet" role="status">{note}</p>}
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

  const folder = (value: string, set: (v: string) => void, browse: () => void, label: string) => (
    <div className="row">
      <input className="input grow" value={value} aria-label={label} spellCheck={false} onChange={e => set(e.target.value)} />
      <button className="btn" onClick={browse}>Browse</button>
    </div>
  )
  const option = (key: 'recursive_loading' | 'show_books' | 'confirm_delete' | 'overwrite_existing', label: string, desc: string) => (
    <Field label={label} desc={desc} id={key}>
      <Toggle value={draft.options[key]} onChange={v => onChange({ options: { ...draft.options, [key]: v } })} labelledBy={key} />
    </Field>
  )

  return (
    <>
      <section>
        <h3>Folders</h3>
        <Field label="Pictures">{folder(draft.src, v => onChange({ src: v }), browseSrc, 'Pictures folder')}</Field>
        <Field label="Kept files" desc="Left empty, Keep skips past files without moving them.">
          {folder(draft.keep, v => onChange({ keep: v }), browseKeep, 'Kept files folder')}
        </Field>
        <Field label="Rejected files" desc="Left empty, they go in a Rejected folder beside the originals.">
          {folder(draft.reject || '', v => onChange({ reject: v }), browseReject, 'Rejected files folder')}
        </Field>
        {option('overwrite_existing', 'Replace files with the same name', 'Applies to kept and rejected files. Off keeps both and adds a number.')}
      </section>

      <section>
        <h3>What to show</h3>
        <Field label="Start in">
          <Seg
            options={[{ value: 'view', label: 'View' }, { value: 'sort', label: 'Sort' }]}
            value={draft.app_mode === 'sort' ? 'sort' : 'view'}
            onChange={v => onChange({ app_mode: v as Config['app_mode'] })}
          />
        </Field>
        {option('recursive_loading', 'Include subfolders', 'Used the next time a folder is opened.')}
        {option('show_books', 'Include books and PDFs', 'You can still open a single book when this is off.')}
        <Field label="Picture types">
          <div className="chips">
            {FILE_TYPE_OPTIONS.map(ext => {
              const on = !!draft.options.file_types?.includes(ext)
              return <button key={ext} className={on ? 'on' : ''} aria-pressed={on} onClick={() => toggleFileType(ext)}>{ext}</button>
            })}
          </div>
        </Field>
      </section>

      <section>
        <h3>Deleting</h3>
        <TrashControl />
        {option('confirm_delete', 'Ask before deleting for good', 'Delete Permanently skips the trash. The Delete key never asks, because you can undo it.')}
      </section>
    </>
  )
}
