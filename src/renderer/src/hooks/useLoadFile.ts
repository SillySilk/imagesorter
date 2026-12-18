import { useCallback } from 'react'
import { useApp } from '../context/AppContext'
import { samePath } from '../utils/paths'

function getDirFromPath(filePath: string): string {
  const lastSlash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'))
  return lastSlash > 0 ? filePath.substring(0, lastSlash) : filePath
}

export function useLoadFile() {
  const { state, dispatch } = useApp()

  const loadFile = useCallback(async () => {
    const filePath = await window.api.dialog.openFile()
    if (!filePath) return

    const dir = getDirFromPath(filePath)
    const config = state.config

    dispatch({ type: 'SET_LOADING', payload: true })
    try {
      const fileTypes = config?.options?.file_types || []
      const files = await window.api.scanner.scan({
        dir, recursive: false, fileTypes,
        includeBooks: config?.options?.show_books ?? true,
        alwaysInclude: filePath
      })

      if (config) {
        const updated = { ...config, src: dir }
        await window.api.config.save(updated)
        dispatch({ type: 'SET_CONFIG', payload: updated })
      }

      dispatch({ type: 'SET_FILES', payload: files })
      const idx = files.findIndex(f => samePath(f.full_path, filePath))
      if (idx >= 0) dispatch({ type: 'SELECT_FILE', payload: idx })
    } finally {
      dispatch({ type: 'SET_LOADING', payload: false })
    }
  }, [state.config, dispatch])

  return { loadFile }
}
