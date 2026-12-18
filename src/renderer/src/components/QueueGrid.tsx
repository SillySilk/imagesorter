import React, { useEffect, useState, useRef } from 'react'
import { useApp } from '../context/AppContext'
import { ensureCover, dropQueuedCovers } from '../books/covers'

const THUMB_BATCH = 20

// The grid unmounts whenever the rail switches between Cull/Sort and Books.
// Without this the remount would re-decode every thumbnail in the folder.
// Same rules as the component's own cache: keyed by full_path, and valid only
// for the filesToken it was built under.
const shared: { token: number; map: Map<string, string> } = { token: -1, map: new Map() }

/** The Queue thumbnail grid, shared by the Inspector and the Books panel. */
export default function QueueGrid() {
  const { state, dispatch } = useApp()
  const { files, currentIndex, dispositions, filesToken } = state

  // Keyed by path, never by index. Culling shifts every later index, so an
  // index-keyed cache shows each file its former neighbour's thumbnail.
  const [thumbMap, setThumbMap] = useState<Map<string, string>>(() =>
    shared.token === filesToken ? shared.map : new Map())
  const currentCellRef = useRef<HTMLDivElement>(null)
  const thumbMapRef = useRef(thumbMap)
  thumbMapRef.current = thumbMap
  const inFlightRef = useRef<Set<string>>(new Set())
  const loadGenRef = useRef(0)  // bumped per folder, to discard results from the previous one

  // A genuinely new folder — only SET_FILES bumps filesToken. Drop the cache
  // and invalidate anything still in flight for the previous folder.
  useEffect(() => {
    // Remounted on the same folder (a tab switch): keep what we have.
    if (shared.token === filesToken) return
    shared.token = filesToken
    dropQueuedCovers()
    loadGenRef.current++
    inFlightRef.current.clear()
    // Clear the ref too, not just the state. The effect below runs in this same
    // commit and reads the ref — if it still saw the old map it would compute
    // "nothing missing" and never reload. That blanked the grid permanently on
    // F5 (same folder reloaded, so every path was still a hit in the old map).
    thumbMapRef.current = new Map()
    setThumbMap(new Map())
  }, [filesToken])

  useEffect(() => { shared.map = thumbMap }, [thumbMap])

  // Hidden by a rail-tab switch: stop this grid's loading. The next grid picks
  // up whatever is still missing.
  useEffect(() => () => { loadGenRef.current++ }, [])

  // Fill in whatever is missing. Deliberately NOT keyed on the `files` array
  // identity for a reset: every keep/reject/delete produces a new array, and
  // resetting here meant one keystroke re-decoded the entire folder.
  useEffect(() => {
    if (files.length === 0) return

    // Drop thumbnails for files that have left the list, so a long culling
    // session doesn't hold base64 for images that are gone.
    const present = new Set(files.map(f => f.full_path))
    let stale = false
    for (const key of thumbMapRef.current.keys()) {
      if (!present.has(key)) { stale = true; break }
    }
    if (stale) {
      const pruned = new Map<string, string>()
      for (const [k, v] of thumbMapRef.current) if (present.has(k)) pruned.set(k, v)
      setThumbMap(pruned)
    }

    const missing = files.filter(f =>
      (f.type === 'image' || f.type === 'book') &&
      !thumbMapRef.current.has(f.full_path) &&
      !inFlightRef.current.has(f.full_path)
    )
    if (missing.length === 0) return

    const gen = loadGenRef.current
    missing.forEach(f => inFlightRef.current.add(f.full_path))
    const put = (path: string, thumb: string) => setThumbMap(prev => new Map(prev).set(path, thumb))

    // Books go through the cover queue, one at a time, beside the image
    // batches rather than inside them: one slow PDF must not hold up the
    // photo thumbnails around it.
    for (const f of missing.filter(m => m.type === 'book')) {
      ensureCover(f)
        .then(cover => cover ? window.api.image.thumbnail({ filePath: cover, width: 64, height: 64 }) : '')
        .catch(() => '')
        .then(thumb => {
          inFlightRef.current.delete(f.full_path)
          if (loadGenRef.current === gen) put(f.full_path, thumb)
        })
    }
    const images = missing.filter(m => m.type === 'image')

    const loadBatch = async (start: number) => {
      const batch = images.slice(start, start + THUMB_BATCH)
      if (batch.length === 0) return

      const results = await Promise.all(
        batch.map(f =>
          window.api.image.thumbnail({ filePath: f.full_path, width: 64, height: 64 })
            .then(thumb => ({ path: f.full_path, thumb }))
            .catch(() => ({ path: f.full_path, thumb: '' }))
        )
      )
      batch.forEach(f => inFlightRef.current.delete(f.full_path))

      // Folder changed under us — these results belong to the old list.
      if (loadGenRef.current !== gen) return

      setThumbMap(prev => {
        const next = new Map(prev)
        results.forEach(({ path, thumb }) => next.set(path, thumb))
        return next
      })

      loadBatch(start + THUMB_BATCH)
    }

    loadBatch(0)
  }, [files, filesToken])

  // Scroll current cell into view when index changes
  useEffect(() => {
    currentCellRef.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' as ScrollBehavior })
  }, [currentIndex])

  return (
    <div className="inspector-section">
      <h4>Queue <span className="num">{files.length > 0 ? `${currentIndex + 1} / ${files.length}` : '—'}</span></h4>
      <div className="queue-scroll">
        <div className="queue">
          {files.map((f, i) => {
            const isCurrent = i === currentIndex
            const disp = dispositions[f.full_path]
            const thumb = thumbMap.get(f.full_path)
            return (
              <div
                key={f.full_path}
                ref={isCurrent ? currentCellRef : null}
                className={`queue-cell${isCurrent ? ' current' : disp === 'kept' ? ' kept' : disp === 'rejected' ? ' rejected' : ''}`}
                title={f.filename}
                onClick={() => dispatch({ type: 'SELECT_FILE', payload: i })}
              >
                {thumb
                  ? <img
                      src={`data:image/png;base64,${thumb}`}
                      alt=""
                      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  : <div className="queue-cell-placeholder" />
                }
              </div>
            )
          })}
          {files.length === 0 && Array(8).fill(0).map((_, i) => (
            <div key={`empty-${i}`} className="queue-cell" />
          ))}
        </div>
      </div>
    </div>
  )
}
