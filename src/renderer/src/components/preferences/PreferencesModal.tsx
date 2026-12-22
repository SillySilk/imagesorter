import React, { useState, useEffect, useCallback, useRef } from 'react'
import { useApp } from '../../context/AppContext'
import { IcX } from '../Icons'
import type { Config } from '../../../../main/config'
import { samePath } from '../../utils/paths'
import GeneralTab from './tabs/GeneralTab'
import ControlsTab from './tabs/ControlsTab'

const TABS = [
  { id: 'general', label: 'General' },
  { id: 'sort-controls', label: 'Sort controls' },
  { id: 'view-controls', label: 'View controls' }
]

export default function PreferencesModal() {
  const { state, dispatch } = useApp()
  const [draft, setDraft] = useState<Config | null>(null)
  const [snapshot, setSnapshot] = useState<Config | null>(null)
  const [activeTab, setActiveTab] = useState(state.settingsTab || 'general')

  useEffect(() => {
    if (state.settingsOpen && state.config) {
      const clone = structuredClone(state.config)
      setDraft(clone)
      setSnapshot(clone)
      setActiveTab(state.settingsTab || 'general')
    }
  }, [state.settingsOpen])

  const close = useCallback(() => {
    if (snapshot) {
      dispatch({ type: 'SET_CONFIG', payload: snapshot })
    }
    dispatch({ type: 'CLOSE_SETTINGS' })
  }, [snapshot, dispatch])

  const save = async () => {
    if (!draft) return
    await window.api.config.save(draft)
    dispatch({ type: 'SET_CONFIG', payload: draft })
    dispatch({ type: 'CLOSE_SETTINGS' })

    // Showing or hiding books changes what the folder holds: rescan it now,
    // staying on the same file when it is still there.
    if (snapshot && draft.src && draft.options.show_books !== snapshot.options.show_books) {
      const current = state.files[state.currentIndex]?.full_path
      const files = await window.api.scanner.scan({
        dir: draft.src,
        recursive: draft.options.recursive_loading,
        fileTypes: draft.options.file_types,
        includeBooks: draft.options.show_books
      })
      dispatch({ type: 'SET_FILES', payload: files })
      const idx = current ? files.findIndex(f => samePath(f.full_path, current)) : -1
      if (idx >= 0) dispatch({ type: 'SET_INDEX', payload: idx })
    }
  }

  const reset = async () => {
    const defaults = await window.api.config.reset()
    setDraft(defaults)
    dispatch({ type: 'SET_CONFIG', payload: defaults })
  }

  const handleChange = (patch: Partial<Config>) => {
    if (!draft) return
    const updated = { ...draft, ...patch }
    setDraft(updated)
    dispatch({ type: 'SET_CONFIG', payload: updated })
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!state.settingsOpen) return
      if (e.key === 'Escape') close()
      if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save() }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [state.settingsOpen, close, save])

  // Focus moves into the window so Tab starts here, not on the picture behind.
  const dialogRef = useRef<HTMLDivElement>(null)
  const shown = state.settingsOpen && !!draft
  useEffect(() => { if (shown) dialogRef.current?.focus() }, [shown])

  if (!state.settingsOpen || !draft) return null

  return (
    <div className="scrim" onClick={e => { if (e.target === e.currentTarget) close() }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title" tabIndex={-1} ref={dialogRef} onClick={e => e.stopPropagation()}>
        <header>
          <h2 id="settings-title">Settings</h2>
          <nav className="seg" aria-label="Settings pages">
            {TABS.map(({ id, label }) => (
              <button key={id} className={activeTab === id ? 'on' : ''} aria-current={activeTab === id ? 'page' : undefined} onClick={() => setActiveTab(id)}>
                {label}
              </button>
            ))}
          </nav>
          <button className="icon-btn" aria-label="Close without saving" title="Close without saving (Esc)" onClick={close}><IcX /></button>
        </header>

        <div className="modal-content">
          {activeTab === 'general' && <GeneralTab draft={draft} onChange={handleChange} />}
          {activeTab === 'sort-controls' && <ControlsTab mode="sort" draft={draft} onChange={handleChange} />}
          {activeTab === 'view-controls' && <ControlsTab mode="view" draft={draft} onChange={handleChange} />}
        </div>

        <footer>
          <button className="btn quiet-btn" onClick={reset}>Go back to the original settings</button>
          <span className="grow" />
          <button className="btn" onClick={close}>Cancel</button>
          <button className="btn primary" title="Ctrl+S" onClick={save}>Save</button>
        </footer>
      </div>
    </div>
  )
}
