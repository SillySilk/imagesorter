import { useSyncExternalStore } from 'react'
import type { TocItem } from './foliate'

/** What the action router and the Books panel can ask of the mounted reader. */
export interface ReaderControls {
  prev(): void
  next(): void
  first(): void
  last(): void
  /** Fixed layout: zoom. Reflowable: font size ±10%. */
  zoom(delta: 1 | -1): void
  goTo(href: string): void
  /** Writes a reading position still waiting out its save delay. Called before
   *  the book is moved, so the position lands under the path it is moving from. */
  flush(): Promise<void>
}

export interface BookInfo {
  title: string
  author: string
  toc: TocItem[]
  fixedLayout: boolean
  fraction: number
  page?: { current: number; total: number }
  tocLabel?: string
  tocHref?: string
}

let active: ReaderControls | null = null
export function setActiveReader(r: ReaderControls | null): void { active = r }
export function getActiveReader(): ReaderControls | null { return active }

let info: BookInfo | null = null
const listeners = new Set<() => void>()
export function setBookInfo(next: BookInfo | null): void {
  info = next
  listeners.forEach(l => l())
}
export function getBookInfo(): BookInfo | null { return info }
export function useBookInfo(): BookInfo | null {
  return useSyncExternalStore(
    cb => { listeners.add(cb); return () => { listeners.delete(cb) } },
    () => info
  )
}
