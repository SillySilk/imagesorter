import React, { useState, useRef, useEffect } from 'react'
import { useApp } from '../context/AppContext'
import { useLoadFile } from '../hooks/useLoadFile'
import { useLoadFolder } from '../hooks/useLoadFolder'
import { IcDown, IcFile, IcFolder, IcDownload, IcCopy, IcPrint, IcReveal } from './Icons'

export default function FileMenu() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const { state } = useApp()
  const { loadFile } = useLoadFile()
  const { loadFolder } = useLoadFolder()

  const currentFile = state.files.length > 0 ? state.files[state.currentIndex] : null
  const hasFile = currentFile !== null
  const isImage = hasFile && currentFile!.type === 'image'

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', handler)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', handler)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const run = (fn: () => void) => { setOpen(false); fn() }

  const handleSaveAs = async () => {
    if (!currentFile) return
    await window.api.dialog.saveAs({ filePath: currentFile.full_path })
  }

  const handlePrint = async () => {
    if (!currentFile) return
    await window.api.window.print({ filePath: currentFile.full_path })
  }

  const handleCopy = async () => {
    if (!currentFile) return
    await window.api.image.copyToClipboard({ filePath: currentFile.full_path })
  }

  const handleReveal = () => {
    if (!currentFile) return
    window.api.shell.showInExplorer({ filePath: currentFile.full_path })
  }

  return (
    <div className="file-menu" ref={ref}>
      <button
        className={`tab${open ? ' open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
      >
        File <IcDown />
      </button>

      {open && (
        <div className="file-menu-dropdown" role="menu">
          <button role="menuitem" onClick={() => run(() => loadFolder())}>
            <IcFolder /> Open folder <kbd>Ctrl+O</kbd>
          </button>
          <button role="menuitem" onClick={() => run(loadFile)}>
            <IcFile /> Open one file
          </button>
          <hr />
          <button role="menuitem" disabled={!hasFile} onClick={() => run(handleSaveAs)}>
            <IcDownload /> Save a copy
          </button>
          <button role="menuitem" disabled={!isImage} onClick={() => run(handlePrint)}>
            <IcPrint /> Print
          </button>
          <button role="menuitem" disabled={!isImage} onClick={() => run(handleCopy)}>
            <IcCopy /> Copy picture
          </button>
          <button role="menuitem" disabled={!hasFile} onClick={() => run(handleReveal)}>
            <IcReveal /> Show in Explorer
          </button>
        </div>
      )}
    </div>
  )
}
