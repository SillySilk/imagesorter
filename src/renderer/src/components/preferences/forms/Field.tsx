import React, { ReactNode } from 'react'

interface FieldProps {
  label: string
  desc?: string
  /** Id for the label, so a switch can be named by it. */
  id?: string
  children: ReactNode
}

export function Field({ label, desc, id, children }: FieldProps) {
  return (
    <div className="field">
      <div>
        <span id={id}>{label}</span>
        {desc && <p className="quiet">{desc}</p>}
      </div>
      <div>{children}</div>
    </div>
  )
}

interface ToggleProps {
  value: boolean
  onChange: (v: boolean) => void
  labelledBy: string
}
export function Toggle({ value, onChange, labelledBy }: ToggleProps) {
  return (
    <button className={`toggle${value ? ' on' : ''}`} role="switch" aria-checked={value} aria-labelledby={labelledBy} onClick={() => onChange(!value)}>
      <i /><span>{value ? 'On' : 'Off'}</span>
    </button>
  )
}

interface ChoiceProps {
  options: { value: string; label: string }[]
  value: string
  onChange: (v: string) => void
  name?: string
}
export function Seg({ options, value, onChange }: ChoiceProps) {
  return (
    <div className="seg" role="group">
      {options.map(o => (
        <button key={o.value} className={value === o.value ? 'on' : ''} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Select({ options, value, onChange, name }: ChoiceProps) {
  return (
    <select className="input" value={value} aria-label={name} onChange={e => onChange(e.target.value)}>
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )
}

interface SliderProps {
  min: number
  max: number
  value: number
  onChange: (v: number) => void
  suffix?: string
  name: string
}
export function Slider({ min, max, value, onChange, suffix = '', name }: SliderProps) {
  return (
    <div className="row">
      <input
        type="range" min={min} max={max} value={value} aria-label={name}
        className="slider"
        style={{ '--p': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties}
        onChange={e => onChange(Number(e.target.value))}
      />
      <span className="amount">{value}{suffix}</span>
    </div>
  )
}
