// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'

vi.mock('electron', () => ({ app: { getPath: () => 'C:\\fake\\userData' } }))

const { AppProvider, useApp } = await import('../../src/renderer/src/context/AppContext')
const { useActionRouter } = await import('../../src/renderer/src/hooks/useActionRouter')
const { setActiveReader } = await import('../../src/renderer/src/books/readerBridge')

type FileInfo = { filename: string; relative_path: string; full_path: string; type: 'image' | 'video' | 'book' }
const IMG: FileInfo = { filename: 'a.jpg', relative_path: '', full_path: 'D:\\lib\\a.jpg', type: 'image' }
const BOOK: FileInfo = { filename: 'n.epub', relative_path: '', full_path: 'D:\\lib\\n.epub', type: 'book' }
const IMG2: FileInfo = { filename: 'c.jpg', relative_path: '', full_path: 'D:\\lib\\c.jpg', type: 'image' }

const modeSettings = {
  button_mappings: { left_click: 'next', right_click: 'context_menu', middle_click: 'random' },
  wheel_mappings: { wheel_up: 'previous', wheel_down: 'next' },
  key_mappings: { ArrowRight: 'next', ArrowLeft: 'previous' }
}
const config = {
  src: 'D:\\lib', keep: 'D:\\lib\\Keep', reject: 'D:\\lib\\Rejected', app_mode: 'view',
  sort_settings: modeSettings, view_settings: modeSettings,
  options: { confirm_delete: true, file_types: ['jpg'], recursive_loading: false, overwrite_existing: true, show_books: true },
  appearance: { theme: 'burgundy', accent: '#a82d44', density: 'comfortable' },
  utilities: { cinema: { auto_switch: true }, convert: {}, upscale: {}, books: {} }
}

let api: Record<string, any>
const reader = { prev: vi.fn(), next: vi.fn(), first: vi.fn(), last: vi.fn(), zoom: vi.fn(), goTo: vi.fn(), flush: vi.fn().mockResolvedValue(undefined) }

function installApi() {
  api = {
    config: { load: vi.fn().mockResolvedValue(config), save: vi.fn().mockResolvedValue({ ok: true }) },
    app: {
      version: vi.fn().mockResolvedValue('0.7.0'),
      getPendingFile: vi.fn().mockResolvedValue(null),
      onOpenFile: vi.fn(() => () => {}),
      onCanvasAction: vi.fn(() => () => {})
    },
    scanner: { scan: vi.fn().mockResolvedValue([]) },
    file: { trash: vi.fn(async ({ filePath }: { filePath: string }) => ({ ok: true, entry: { id: 't1', originalPath: filePath, trashPath: 'T:\\1' } })) },
    books: { movePosition: vi.fn().mockResolvedValue(undefined) },
    dialog: { confirm: vi.fn().mockResolvedValue(true) }
  }
  ;(globalThis as unknown as { window: { api: unknown } }).window.api = api
}

async function setup(tab: 'sort' | 'books', index = 1) {
  installApi()
  const wrapper = ({ children }: { children: React.ReactNode }) => <AppProvider>{children}</AppProvider>
  const v = renderHook(() => { useActionRouter(); return useApp() }, { wrapper })
  await waitFor(() => expect(v.result.current.state.config).toBeTruthy())
  act(() => { v.result.current.dispatch({ type: 'SET_FILES', payload: [IMG, BOOK, IMG2] }) })
  act(() => { v.result.current.dispatch({ type: 'SET_INDEX', payload: index }) })
  act(() => { v.result.current.dispatch({ type: 'SET_RAIL_TAB', payload: tab }) })
  return v
}

const press = (key: string, code = key) =>
  act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key, code, cancelable: true })) })

beforeEach(() => { vi.clearAllMocks(); setActiveReader(reader) })

describe('action router — Books tab', () => {
  it('ArrowRight turns the page in Books', async () => {
    const v = await setup('books')
    press('ArrowRight')
    expect(reader.next).toHaveBeenCalledTimes(1)
    expect(v.result.current.state.currentIndex).toBe(1)
  })

  it('PageUp, Home and End drive the reader', async () => {
    await setup('books')
    press('PageUp'); press('Home'); press('End')
    expect(reader.prev).toHaveBeenCalledTimes(1)
    expect(reader.first).toHaveBeenCalledTimes(1)
    expect(reader.last).toHaveBeenCalledTimes(1)
  })

  it('ArrowRight in Sort on a book moves to the next file', async () => {
    const v = await setup('sort')
    press('ArrowRight')
    expect(reader.next).not.toHaveBeenCalled()
    expect(v.result.current.state.currentIndex).toBe(2)
    expect(v.result.current.state.railTab).toBe('sort')
  })

  it('] onto an image switches back to sort', async () => {
    const v = await setup('books')
    press(']', 'BracketRight')
    expect(v.result.current.state.currentIndex).toBe(2)
    expect(v.result.current.state.railTab).toBe('sort')
  })

  it('[ from the first file wraps to the last', async () => {
    const v = await setup('books')
    act(() => { v.result.current.dispatch({ type: 'SET_FILES', payload: [BOOK, IMG, IMG2] }) })
    act(() => { v.result.current.dispatch({ type: 'SELECT_FILE', payload: 0 }) })
    press('[', 'BracketLeft')
    expect(v.result.current.state.currentIndex).toBe(2)
  })

  it('Delete on a book in Books trashes it', async () => {
    await setup('books')
    press('Delete')
    await waitFor(() => expect(api.file.trash).toHaveBeenCalledWith({ filePath: BOOK.full_path }))
    expect(reader.next).not.toHaveBeenCalled()
  })

  it('keys ignored while settings open', async () => {
    const v = await setup('books')
    act(() => { v.result.current.dispatch({ type: 'OPEN_SETTINGS' }) })
    press('ArrowRight')
    expect(reader.next).not.toHaveBeenCalled()
  })

  it('wheel down turns the page in Books', async () => {
    const v = await setup('books')
    act(() => { document.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true })) })
    expect(reader.next).toHaveBeenCalledTimes(1)
    expect(v.result.current.state.currentIndex).toBe(1)
  })

  it('Ctrl+wheel zooms the reader', async () => {
    await setup('books')
    act(() => { document.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, cancelable: true })) })
    expect(reader.zoom).toHaveBeenCalledWith(1)
  })
})
