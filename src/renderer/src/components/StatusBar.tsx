import React from 'react'
import { useApp } from '../context/AppContext'
import { useFileActions } from '../hooks/useFileActions'
import { actionLabel } from '../utils/actions'
import { IcUndo } from './Icons'

const UNDO_WORD = { keep: 'keep', reject: 'reject', delete: 'delete' } as const

export default function StatusBar() {
  const { state } = useApp()
  const { undo } = useFileActions()
  const { mode, config, files, sessionStats, undoEntry } = state
  const settings = config?.[`${mode}_settings`]
  const touched = sessionStats.kept + sessionStats.rejected + sessionStats.deleted > 0

  return (
    <footer className="statusbar">
      {config?.src && files.length > 0 && <span className="path" title={config.src}>{config.src}</span>}
      <span className="grow" />
      {files.length > 0 && settings && (
        <span className="hints">
          Click: <b>{actionLabel(settings.button_mappings.left_click)}</b>
          <span className="gap" />
          Right-click: <b>{actionLabel(settings.button_mappings.right_click)}</b>
        </span>
      )}
      {touched && (
        <span role="status">
          Kept {sessionStats.kept}, rejected {sessionStats.rejected}, deleted {sessionStats.deleted}
        </span>
      )}
      {undoEntry && (
        <button className="btn small" title={`Puts ${undoEntry.file.filename} back (Ctrl+Z)`} onClick={() => undo()}>
          <IcUndo /> Undo {UNDO_WORD[undoEntry.kind]}
        </button>
      )}
    </footer>
  )
}
