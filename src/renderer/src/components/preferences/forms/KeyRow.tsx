import React, { useState } from 'react'
import { IcTrash } from '../../Icons'
import { Select } from './Field'
import { ACTIONS } from '../../../utils/actions'
import { formatKey } from '../../../utils/formatters'
import type { Action } from '../../../../../main/config'

interface KeyRowProps {
  label: string
  action: Action
  onActionChange: (action: Action) => void
  /** Only keys can be removed; every mouse button always has an entry. */
  onDelete?: () => void
}

export function KeyRow({ label, action, onActionChange, onDelete }: KeyRowProps) {
  return (
    <div className="keyrow">
      <span>{label}</span>
      <Select value={action} onChange={v => onActionChange(v as Action)} options={ACTIONS} name={`${label} does`} />
      {onDelete && (
        <button className="icon-btn" onClick={onDelete} title={`Remove ${label}`} aria-label={`Remove ${label}`}><IcTrash /></button>
      )}
    </div>
  )
}

export function AddKeyRow({ onAdd }: { onAdd: (key: string, action: Action) => void }) {
  const [capturing, setCapturing] = useState(false)
  const [captured, setCaptured] = useState('')
  const [action, setAction] = useState<Action>('next')

  const handleKeyDown = (e: React.KeyboardEvent) => {
    e.preventDefault()
    setCaptured(e.code || e.key)
    setCapturing(false)
  }

  if (!capturing && !captured) {
    return <button className="btn" onClick={() => setCapturing(true)}>Add a key</button>
  }

  return (
    <div className="keyrow adding">
      {capturing
        ? <input autoFocus className="input" placeholder="Press a key" aria-label="Press a key" onKeyDown={handleKeyDown} readOnly />
        : <span>{formatKey(captured)}</span>}
      <Select value={action} onChange={v => setAction(v as Action)} options={ACTIONS} name="What the key does" />
      <button className="btn" onClick={() => { onAdd(captured, action); setCaptured(''); setAction('next') }} disabled={!captured}>Add</button>
      <button className="btn quiet-btn" onClick={() => { setCaptured(''); setCapturing(false) }}>Cancel</button>
    </div>
  )
}
