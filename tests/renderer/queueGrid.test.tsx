// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, act, waitFor } from '@testing-library/react'

vi.mock('electron', () => ({ app: { getPath: () => 'C:\\fake\\userData' } }))

const { AppProvider, useApp } = await import('../../src/renderer/src/context/AppContext')
const { default: QueueGrid } = await import('../../src/renderer/src/components/QueueGrid')

type FileInfo = { filename: string; relative_path: string; full_path: string; type: 'image' | 'video' | 'book' }
const files: FileInfo[] = ['a.jpg', 'b.jpg', 'c.jpg'].map(n => ({ filename: n, relative_path: '', full_path: `D:\\lib\\${n}`, type: 'image' }))

let api: Record<string, any>
function installApi() {
  api = {
    config: { load: vi.fn().mockResolvedValue({ src: '', keep: '', options: {}, utilities: {}, appearance: { theme: 'burgundy', accent: '#a82d44', density: 'comfortable' } }), save: vi.fn() },
    app: { version: vi.fn().mockResolvedValue('0.7.0'), getPendingFile: vi.fn().mockResolvedValue(null), onOpenFile: vi.fn(() => () => {}), onCanvasAction: vi.fn(() => () => {}) },
    scanner: { scan: vi.fn().mockResolvedValue([]) },
    image: { thumbnail: vi.fn().mockResolvedValue('AAAA') }
  }
  ;(globalThis as unknown as { window: { api: unknown } }).window.api = api
}

// Mounts the grid (toggleable, like switching rail tabs) inside one provider.
let ctl: { app: ReturnType<typeof useApp>; setShown: (v: boolean) => void }
function Harness() {
  const app = useApp()
  const [shown, setShown] = React.useState(true)
  ctl = { app, setShown }
  return shown ? <QueueGrid /> : null
}

beforeEach(() => { installApi() })
Element.prototype.scrollIntoView = () => {}

describe('QueueGrid thumbnail cache', () => {
  it('switching tabs does not refetch thumbnails', async () => {
    render(<AppProvider><Harness /></AppProvider>)
    await waitFor(() => expect(ctl.app.state.config).toBeTruthy())
    act(() => { ctl.app.dispatch({ type: 'SET_FILES', payload: files }) })
    await waitFor(() => expect(api.image.thumbnail).toHaveBeenCalledTimes(3))

    act(() => { ctl.setShown(false) })
    act(() => { ctl.setShown(true) })
    await new Promise(r => setTimeout(r, 50))
    expect(api.image.thumbnail).toHaveBeenCalledTimes(3)
  })

  it('new filesToken refetches', async () => {
    render(<AppProvider><Harness /></AppProvider>)
    await waitFor(() => expect(ctl.app.state.config).toBeTruthy())
    act(() => { ctl.app.dispatch({ type: 'SET_FILES', payload: files }) })
    await waitFor(() => expect(api.image.thumbnail).toHaveBeenCalledTimes(3))
    act(() => { ctl.app.dispatch({ type: 'SET_FILES', payload: files }) })   // F5: same folder, new token
    await waitFor(() => expect(api.image.thumbnail).toHaveBeenCalledTimes(6))
  })

  it('stops loading thumbnails when the grid is hidden', async () => {
    // Switching rail tabs mid-load used to leave the old grid's batches
    // running to the end of the folder beside the new grid's.
    const many = Array.from({ length: 45 }, (_, i) => ({ filename: `${i}.jpg`, relative_path: '', full_path: `D:\\big\\${i}.jpg`, type: 'image' as const }))
    let release!: () => void
    const gate = new Promise<void>(r => { release = r })
    api.image.thumbnail = vi.fn(() => gate.then(() => 'AAAA'))
    render(<AppProvider><Harness /></AppProvider>)
    await waitFor(() => expect(ctl.app.state.config).toBeTruthy())
    act(() => { ctl.app.dispatch({ type: 'SET_FILES', payload: many }) })
    await waitFor(() => expect(api.image.thumbnail).toHaveBeenCalledTimes(20))
    act(() => { ctl.setShown(false) })
    release()
    await new Promise(r => setTimeout(r, 50))
    expect(api.image.thumbnail).toHaveBeenCalledTimes(20)
  })
})

