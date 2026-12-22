import React from 'react'
import { AppProvider, useApp } from './context/AppContext'
import TitleBar from './components/TitleBar'
import Canvas from './components/Canvas'
import Inspector from './components/Inspector'
import UtilitiesPanel from './components/utilities/UtilitiesPanel'
import BooksPanel from './components/books/BooksPanel'
import StatusBar from './components/StatusBar'
import PreferencesModal from './components/preferences/PreferencesModal'

function AppShell() {
  const { state } = useApp()
  // With nothing open there are no facts or thumbnails to show, so the opening
  // painting gets the whole width.
  const panel = state.railTab === 'utils' ? <UtilitiesPanel />
    : state.railTab === 'books' ? <BooksPanel />
    : state.files.length > 0 ? <Inspector />
    : null

  return (
    <div className="app">
      <TitleBar />
      <div className={`main${panel ? '' : ' no-panel'}`}>
        <Canvas />
        {panel}
      </div>
      <StatusBar />
      <PreferencesModal />
    </div>
  )
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  )
}
