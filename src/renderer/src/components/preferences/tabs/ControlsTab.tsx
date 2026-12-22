import React from 'react'
import { KeyRow, AddKeyRow } from '../forms/KeyRow'
import { formatKey } from '../../../utils/formatters'
import type { Config, ModeSettings } from '../../../../../main/config'

interface Props {
  mode: 'sort' | 'view'
  draft: Config
  onChange: (updated: Partial<Config>) => void
}

const BUTTON_LABELS: Record<string, string> = {
  left_click: 'Left click',
  right_click: 'Right click',
  middle_click: 'Middle click',
  wheel_up: 'Wheel up',
  wheel_down: 'Wheel down'
}

export default function ControlsTab({ mode, draft, onChange }: Props) {
  const settingsKey = `${mode}_settings` as 'sort_settings' | 'view_settings'
  const settings: ModeSettings = draft[settingsKey]

  const updateSettings = (patch: Partial<ModeSettings>) => {
    onChange({ [settingsKey]: { ...settings, ...patch } })
  }

  return (
    <>
      <p className="quiet">
        {mode === 'sort' ? 'These work while Sort is on.' : 'These work while View is on.'} Delete and Ctrl+Z always work the same way.
      </p>
      <section>
        <h3>Mouse</h3>
        {Object.entries(settings.button_mappings).map(([btn, action]) => (
          <KeyRow
            key={btn}
            label={BUTTON_LABELS[btn] || btn}
            action={action}
            onActionChange={a => updateSettings({ button_mappings: { ...settings.button_mappings, [btn]: a } })}
          />
        ))}
        {Object.entries(settings.wheel_mappings).map(([whl, action]) => (
          <KeyRow
            key={whl}
            label={BUTTON_LABELS[whl] || whl}
            action={action}
            onActionChange={a => updateSettings({ wheel_mappings: { ...settings.wheel_mappings, [whl]: a } })}
          />
        ))}
      </section>

      <section>
        <h3>Keyboard</h3>
        {Object.entries(settings.key_mappings).map(([key, action]) => (
          <KeyRow
            key={key}
            label={formatKey(key)}
            action={action}
            onActionChange={a => updateSettings({ key_mappings: { ...settings.key_mappings, [key]: a } })}
            onDelete={() => {
              const km = { ...settings.key_mappings }
              delete km[key]
              updateSettings({ key_mappings: km })
            }}
          />
        ))}
        <AddKeyRow onAdd={(key, action) => updateSettings({ key_mappings: { ...settings.key_mappings, [key]: action } })} />
      </section>
    </>
  )
}
