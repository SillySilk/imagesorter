// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, act, waitFor, screen, cleanup } from '@testing-library/react'

vi.mock('electron', () => ({ app: { getPath: () => 'C:\\fake\\userData' } }))

const { AppProvider, useApp } = await import('../../src/renderer/src/context/AppContext')
const { default: Canvas } = await import('../../src/renderer/src/components/Canvas')
const { DEFAULT_CONFIG } = await import('../../src/main/config')

const files = ['a.jpg', 'b.jpg', 'c.jpg'].map(n => ({ filename: n, relative_path: '', full_path: `D:\\lib\\${n}`, type: 'image' as const }))

let ctx: ReturnType<typeof useApp>
const Harness = () => { ctx = useApp(); return <Canvas /> }

/** What the next picture load does. jsdom never loads images itself. */
let loads = true

beforeEach(() => {
  cleanup()
  loads = true
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('Image', class {
    onload?: () => void; onerror?: () => void; naturalWidth = 100; naturalHeight = 50
    set src(_: string) { const ok = loads; setTimeout(() => (ok ? this.onload : this.onerror)?.()) }
  })
  ;(window as unknown as { api: unknown }).api = {
    config: { load: vi.fn().mockResolvedValue(structuredClone(DEFAULT_CONFIG)), save: vi.fn() },
    app: { version: vi.fn().mockResolvedValue('0'), getPendingFile: vi.fn().mockResolvedValue(null), onOpenFile: () => () => {}, onCanvasAction: () => () => {} }
  }
})

const start = async () => {
  render(<AppProvider><Harness /></AppProvider>)
  await waitFor(() => expect(ctx.state.config).toBeTruthy())
}

describe('Canvas', () => {
  it('the mouse still works after going from the opening screen to a folder', async () => {
    // useActionRouter attaches to the canvas element once. If the opening
    // screen and the picture view stopped sharing that element, every click and
    // scroll over a picture would silently do nothing.
    await start()
    expect(screen.getByText('Open a folder')).toBeTruthy()
    act(() => { ctx.dispatch({ type: 'SET_FILES', payload: files }) })
    act(() => { document.querySelector('.stage')!.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })) })
    expect(ctx.state.currentIndex).toBe(1)
  })

  it('says so when a picture cannot be opened, and recovers on the next one', async () => {
    await start()
    loads = false
    act(() => { ctx.dispatch({ type: 'SET_FILES', payload: files }) })
    await waitFor(() => expect(screen.getByText(/can't show this file/)).toBeTruthy())
    expect(screen.queryByLabelText('Copy the picture')).toBeNull()
    loads = true
    act(() => { ctx.dispatch({ type: 'NEXT' }) })
    expect(screen.queryByText(/can't show this file/)).toBeNull()
    expect(screen.getByLabelText('Copy the picture')).toBeTruthy()
  })
})
