import React from 'react'
import { useApp } from '../context/AppContext'
import FileMenu from './FileMenu'
import { IcBook, IcImage, IcMaximize, IcMinimize, IcSettings, IcTools, IcX } from './Icons'

const TABS = [
  { k: 'sort' as const, Icon: IcImage, label: 'Pictures' },
  { k: 'utils' as const, Icon: IcTools, label: 'Tools' },
  { k: 'books' as const, Icon: IcBook, label: 'Books' }
]

const MODES = [
  { k: 'view' as const, label: 'View', title: 'Look through the folder. Clicking the picture never moves it.' },
  { k: 'sort' as const, label: 'Sort', title: 'Clicking the picture keeps or rejects it.' }
]

export default function TitleBar() {
  const { state, dispatch } = useApp()

  return (
    <header className="titlebar">
      <h1 className="brand">Aperture</h1>
      <FileMenu />

      <nav className="tabs" aria-label="Side panel">
        {TABS.map(({ k, Icon, label }) => (
          <button
            key={k}
            className={`tab${state.railTab === k ? ' on' : ''}`}
            aria-current={state.railTab === k ? 'page' : undefined}
            onClick={() => dispatch({ type: 'SET_RAIL_TAB', payload: k })}
          >
            <Icon /> <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="grow" />

      <div className="seg" role="group" aria-label="What clicking a picture does">
        {MODES.map(({ k, label, title }) => (
          <button
            key={k}
            className={state.mode === k ? 'on' : ''}
            aria-pressed={state.mode === k}
            title={title}
            onClick={() => dispatch({ type: 'SET_MODE', payload: k })}
          >{label}</button>
        ))}
      </div>

      <button className="icon-btn" title="Settings (Ctrl+,)" aria-label="Settings" onClick={() => dispatch({ type: 'OPEN_SETTINGS' })}>
        <IcSettings />
      </button>

      <div className="win-controls">
        <button aria-label="Minimize" onClick={() => window.api.window.minimize()}><IcMinimize /></button>
        <button aria-label="Maximize or restore" onClick={() => window.api.window.maximize()}><IcMaximize /></button>
        <button className="close" aria-label="Close" onClick={() => window.api.window.close()}><IcX /></button>
      </div>
    </header>
  )
}
