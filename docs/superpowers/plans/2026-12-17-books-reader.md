# Books Tab (EPUB / PDF reader) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a third rail tab, Books, that reads EPUB/PDF/MOBI/AZW3/FB2/CBZ with foliate-js, shows books as covers in the Cull/Sort grid, and remembers reading position.

**Architecture:** Main process learns a new file type `'book'` (scanner, protocol, config, a position store and a cover cache). The renderer vendors foliate-js as unbundled static files and mounts a `<foliate-view>` in a `BookReader` component that replaces the Canvas image when a book is current and the Books tab is active (Cull/Sort shows the cached cover image instead). A small module-level bridge lets the action router drive whichever reader is mounted.

**Tech Stack:** Electron 33, React 18, TypeScript, electron-vite, Vitest, foliate-js (vendored at commit `78914aef4466eb960965702401634c2cb348e9b1`, MIT, bundles PDF.js 5.5.207, zip.js, fflate).

**Spec:** `docs/superpowers/specs/2026-12-17-books-reader-design.md`

## Global Constraints

- Book extensions: `.epub .pdf .mobi .azw3 .fb2 .fbz .cbz`.
- Book files are served over `aperture://` **from an in-memory buffer**, never a lingering file handle (EPERM on cross-volume keep otherwise).
- Book content must never execute scripts: the page CSP gets an explicit `script-src` without `'unsafe-inline'` and without `blob:` in production.
- Do not make Aperture the default handler for any book extension: only `OpenWithProgids`, `SupportedTypes`, `Capabilities\FileAssociations`. Do not add book extensions to `electron-builder.yml` `fileAssociations`.
- Thumbnail grid stays keyed by `full_path` and reset only on `filesToken`.
- `Delete` and `Ctrl+Z` stay hard-wired above everything else in `useActionRouter`, after the INPUT/TEXTAREA and `settingsOpen` guards, and work on book files.
- Arrow keys / wheel in Cull/Sort are unchanged for every file type, books included.
- No placeholders or fake support: a book that fails to open shows `Couldn't open this book: <reason>` in the Canvas.
- Config schema goes from 9 to 10.
- Rebuild after every change (`/ship-aperture`); commit per task.

## Review Focus

1. **Packaged build loads foliate from `file://`.** Dynamic `import()` and `fetch()` of PDF.js's CSS files must work in `dist/win-unpacked`, not just in dev. Expected: a PDF opens in the packaged app. Covered by Task 4 Step 6 (manual, packaged).
2. **Book scripts blocked.** A scripted EPUB must not run its JS. Expected: no script effect. Covered by Task 4 Step 5 using `epub-test`.
3. **Keep/reject a book while it is open in the reader.** Expected: move succeeds (no EPERM), position follows. Task 8 test `position follows a kept book`, plus Task 4 buffer serving.
4. **Folder with many PDFs (Downloads).** Expected: grid fills progressively, UI stays responsive, and covers are not regenerated on reopen. Task 7 test `cover cache hit skips regeneration`; concurrency fixed at 1.
5. **Book with no cover image / DRM book.** Expected: no cover gives a generated title card (title + author text on the theme background, Builder's call in spec); DRM/corrupt gives an empty grid cell and the Canvas error message. Task 7 test `generateCover falls back to title card when getCover returns null` (this is a designed card, not a placeholder image).

---

## File Map

| File | Responsibility |
|---|---|
| `src/main/scanner.ts` (mod) | `'book'` type, `BOOK_EXTS`, `includeBooks` option |
| `src/main/config.ts` (mod) | `options.show_books`, `utilities.books` reading settings, schema 10 |
| `src/main/index.ts` (mod) | protocol buffer serving for books, `MEDIA_EXTS`, open dialog filter, IPC for positions/covers/info |
| `src/main/bookPositions.ts` (new) | per-book resume position JSON store |
| `src/main/coverCache.ts` (new) | on-disk cover PNG cache keyed by path+size+mtime |
| `src/preload/index.ts` (mod) | `window.api.books.*` |
| `src/renderer/src/context/AppContext.tsx` (mod) | `FileInfo.type` adds `'book'`, `railTab` adds `'books'`, `SELECT_FILE` action |
| `src/renderer/public/foliate/` (new, vendored) | foliate-js files, served unbundled |
| `src/renderer/src/books/foliate.ts` (new) | typed loader for the vendored module |
| `src/renderer/src/books/readerBridge.ts` (new) | `ReaderControls` registry |
| `src/renderer/src/books/covers.ts` (new) | cover generation queue |
| `src/renderer/src/components/books/BookReader.tsx` (new) | mounts `<foliate-view>`, restores/saves position, applies settings |
| `src/renderer/src/components/books/BooksPanel.tsx` (new) | right panel: title/progress, TOC, reading settings, queue grid |
| `src/renderer/src/components/QueueGrid.tsx` (new, extracted) | thumbnail grid shared by Inspector and BooksPanel |
| `src/renderer/src/hooks/useActionRouter.ts` (mod) | book key/wheel routing |
| `src/renderer/src/hooks/useFileActions.ts` (mod) | position follows moves |
| `src/renderer/index.html`, `electron.vite.config.ts` (mod) | CSP |
| `register-associations.ps1` (mod) | Open-with-only book extensions |
| `THIRD_PARTY_NOTICES.md` (new) | foliate-js MIT notice |

---

### Task 1: Book file type, config schema 10, protocol serving

**Files:**
- Modify: `src/main/scanner.ts`, `src/main/config.ts`, `src/main/index.ts:17-46,287-293,108-200`, `src/renderer/src/context/AppContext.tsx:5-10`, `src/renderer/src/hooks/useLoadFolder.ts`, `src/renderer/src/hooks/useLoadFile.ts`, the `scan` call in `AppContext.tsx:~285` and `~322`
- Test: `tests/main/scanner.test.ts` (new), `tests/main/config.test.ts`

**Interfaces:**
- Produces: `FileInfo.type: 'image' | 'video' | 'book'` (both main and renderer copies); `RecursiveScanner.scan(rootDir, recursive, fileTypes, includeBooks = true)`; `BOOK_EXTS: Set<string>` exported from `scanner.ts`; IPC `scanner:scan` accepts `{ dir, recursive, fileTypes, includeBooks }`; `Config.options.show_books: boolean`; `Config.utilities.books: BookSettings` where
  ```ts
  export interface BookSettings {
    theme: 'dark' | 'sepia' | 'light'
    font: 'serif' | 'sans'
    font_size: number      // percent, default 100, range 70–200
    line_height: number    // default 1.5, range 1.0–2.4
    margin: number         // px, default 48, range 0–160
    spread: 'auto' | 'single' | 'double'
    fit: 'page' | 'width'
  }
  ```
  defaults `{ theme: 'dark', font: 'serif', font_size: 100, line_height: 1.5, margin: 48, spread: 'auto', fit: 'page' }`, `show_books: true`.

- [ ] **Step 1: Write failing tests**

`tests/main/scanner.test.ts` (real temp dir, like `fileOps.test.ts`): create `a.jpg`, `b.epub`, `c.PDF`, `d.mobi`, `e.txt`.
- `classifies book extensions as 'book'`: `scan(dir,false,[])` gives types `{a.jpg:'image', b.epub:'book', c.PDF:'book', d.mobi:'book'}`, no `e.txt`.
- `books pass a file_types filter that lists only images`: `scan(dir,false,['jpg'])` includes `b.epub` and `c.PDF`.
- `includeBooks=false hides books`: `scan(dir,false,['jpg'],false)` returns only `a.jpg`.

`tests/main/config.test.ts`:
- `migrate fills book defaults into a v9 config`: v9 config without `show_books`/`utilities.books` gives `out.options.show_books === true`, `out.utilities.books` equals the defaults above, and `out.schema_version === 10`.
- `migrate keeps a saved show_books=false`.

- [ ] **Step 2: Run** `npx vitest run tests/main/scanner.test.ts tests/main/config.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement**
- Scanner: `BOOK_EXTS`, `getFileType` returns `'book'`, and `filterByTypes` lets books through when `includeBooks`, ignoring `fileTypes` (same pattern as video).
- Config: add the fields, `DEFAULT_CONFIG.schema_version = 10`, and `merged.schema_version = 10`. deepMerge supplies the defaults.
- `index.ts`: add book extensions to `MEDIA_EXTS`. Add a `BOOK_MIME` table (`.epub application/epub+zip`, `.pdf application/pdf`, `.cbz application/vnd.comicbook+zip`, everything else `application/octet-stream`) served via `readFile` buffer before the `net.fetch` fallback. Add a second dialog filter `{ name: 'Books & Documents', extensions: ['epub','pdf','mobi','azw3','fb2','fbz','cbz'] }` plus an `All supported` filter listed first.
- Renderer: every `scanner.scan` call passes `includeBooks: config.options.show_books`. The pending-file / `useLoadFile` path passes `includeBooks: true` when the opened file is a book, so a directly-opened book always opens.

- [ ] **Step 4: Run** `npm test`. Expected: all PASS.
- [ ] **Step 5: Commit** `feat(books): add book file type, config schema 10, buffer serving`

---

### Task 2: Reading-position store

**Files:**
- Create: `src/main/bookPositions.ts`
- Modify: `src/main/index.ts` (IPC), `src/preload/index.ts`
- Test: `tests/main/bookPositions.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface BookPosition { cfi: string; fraction: number; updated: number }
  export function getPosition(filePath: string): BookPosition | null
  export function setPosition(filePath: string, pos: { cfi: string; fraction: number }): void
  export function movePosition(from: string, to: string): void
  ```
  Stored at `path.join(app.getPath('userData'), 'book_positions.json')`, keys lowercased full paths. IPC `books:getPosition`, `books:setPosition`, `books:movePosition`, exposed as `window.api.books.getPosition({filePath})`, `.setPosition({filePath, cfi, fraction})`, `.movePosition({from, to})`.

- [ ] **Step 1: Write failing tests** (mock `electron` `app.getPath` to a temp dir before dynamic import, as in `trash.test.ts`):
  - `round trip`: set then get returns the same cfi/fraction.
  - `case-insensitive path`: set `D:\B\x.epub`, get `d:\b\X.EPUB` returns it.
  - `movePosition`: after move, `get(from)` is null and `get(to)` has the value.
  - `survives reload`: `vi.resetModules()`, re-import, get still returns the value (persisted to disk).
  - `corrupt file`: write `{not json` to the store, then `getPosition` returns null and `setPosition` rewrites a valid file.
- [ ] **Step 2: Run** `npx vitest run tests/main/bookPositions.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Read the file synchronously on first use and write the whole file on each `set`/`move` (atomic: write `.tmp` then rename).
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(books): persist per-book reading position`

---

### Task 3: Books rail tab state and deliberate selection

**Files:**
- Modify: `src/renderer/src/context/AppContext.tsx`, `src/renderer/src/components/Rail.tsx`, `src/renderer/src/components/Icons.tsx`, `src/renderer/src/App.tsx`
- Test: `tests/renderer/reducer.test.ts`

**Interfaces:**
- Produces: `AppState.railTab: 'sort' | 'utils' | 'books'`; action `{ type: 'SELECT_FILE'; payload: number }`: sets `currentIndex`, resets zoom/pan as `SET_INDEX` does, then sets `railTab` to `'books'` if the file is a book, otherwise `'sort'` if the current tab was `'books'`, otherwise unchanged. `NEXT`/`PREVIOUS`/`SET_INDEX` never touch `railTab`.
- Rail: third item `{ k: 'books', Icon: IcBook, label: 'Books' }` (hand-written SVG open-book icon in `Icons.tsx`, same stroke style as the others). `App.tsx`: `railTab === 'books'` renders `<BooksPanel />` (a stub in this task: an `<aside className="inspector">` with "No book open"; Task 6 fills it in).

- [ ] **Step 1: Write failing tests** in `reducer.test.ts`:
  - `SELECT_FILE onto a book switches to books` (files `[img, book]`, tab `'sort'`, select 1 gives `'books'`).
  - `SELECT_FILE onto an image from books returns to sort`.
  - `SELECT_FILE onto an image from utils stays utils`.
  - `NEXT onto a book does not change railTab` (tab `'sort'`, NEXT gives `'sort'`).
- [ ] **Step 2: Run** `npx vitest run tests/renderer/reducer.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the reducer case, Rail item, icon and App switch.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(books): add Books rail tab and deliberate file selection`

---

### Task 4: Vendor foliate-js, CSP, BookReader in the Canvas

**Files:**
- Create: `src/renderer/public/foliate/**` (copy of the repo at the pinned commit, minus `tests/`, `rollup/`, `reader.html`, `reader.js`, `ui/`, `eslint.config.js`, `package*.json`, and `*.map`), `THIRD_PARTY_NOTICES.md`, `src/renderer/src/books/foliate.ts`, `src/renderer/src/books/readerBridge.ts`, `src/renderer/src/components/books/BookReader.tsx`
- Modify: `src/renderer/index.html`, `electron.vite.config.ts`, `src/renderer/src/components/Canvas.tsx`, `src/renderer/src/styles/index.css`

**Interfaces:**
- `foliate.ts`: `export async function loadFoliate(): Promise<void>`. It runs `import(/* @vite-ignore */ new URL('foliate/view.js', document.baseURI).href)` once and memoizes it. `export async function openBookFile(filePath: string): Promise<File>` fetches `aperture://<encoded path>` and returns `new File([blob], basename)`. Type declaration for the `foliate-view` element: `open(file)`, `init({lastLocation})`, `goTo`, `goLeft/goRight`, `prev/next`, `goToFraction(f)`, `renderer` (with `setAttribute`, `setStyles`), `book` (`toc`, `metadata`, `rendition`, `dir`, `getCover?`), events `relocate` (`detail: { cfi, fraction, tocItem, location: { current, total } }`) and `load`.
- `readerBridge.ts`:
  ```ts
  export interface ReaderControls {
    prev(): void; next(): void; first(): void; last(): void
    zoom(delta: 1 | -1): void   // fixed layout: zoom; reflowable: font_size ±10
    goTo(href: string): void
  }
  export function setActiveReader(r: ReaderControls | null): void
  export function getActiveReader(): ReaderControls | null
  ```
- `BookReader({ file, settings, onInfo })`. `onInfo(info: BookInfo)` reports to the panel. `BookInfo = { title: string; author: string; toc: TocItem[]; fixedLayout: boolean; fraction: number; page?: { current: number; total: number }; tocLabel?: string }` and `TocItem = { label: string; href: string; subitems?: TocItem[] }`. Keep `BookInfo` in a shared slot in `readerBridge.ts` (`setBookInfo`/`useBookInfo` hook via a tiny subscribe/emit) so the panel can read it without prop drilling.

- [ ] **Step 1: Vendor.** Copy the files and write `THIRD_PARTY_NOTICES.md` with foliate-js's MIT licence text, commit hash, and the licences of bundled PDF.js (Apache-2.0), zip.js (BSD-3) and fflate (MIT).
- [ ] **Step 2: CSP.** In `index.html` add `script-src 'self'; frame-src 'self' blob:; worker-src 'self' blob:; child-src blob:; style-src 'self' 'unsafe-inline' blob: https://fonts.googleapis.com; font-src 'self' data: blob: https://fonts.gstatic.com; img-src 'self' data: aperture: blob:; connect-src 'self' aperture: blob: data:`, keeping the existing `media-src`. In `electron.vite.config.ts` add a renderer plugin `{ name: 'dev-csp', apply: 'serve', transformIndexHtml: h => h.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'") }` so React refresh works in dev only.
- [ ] **Step 3: BookReader.** In `Canvas.tsx`, add `const isBook = currentFile?.type === 'book'`. When `isBook && railTab === 'books'`, render `<BookReader>` in place of the image frame (like `CinemaPlayer`). When `isBook && railTab !== 'books'`, render the cover: `aperture://<coverPath>` from Task 7. Until Task 7 lands, show the Canvas message `Open the Books tab to read`, which is real copy, not a placeholder image. BookReader: `loadFoliate()` → `openBookFile` → create `foliate-view` → `view.open(file)` → `view.init({ lastLocation: (await books.getPosition())?.cfi })`. On `relocate`, debounce 500 ms and call `books.setPosition`. Apply `settings` (Task 6 wires the controls): reflowable via `renderer.setAttribute('flow','paginated')`, `max-column-count` (1/2/auto), `margin`, `gap`, and `renderer.setStyles(css)` for font/size/line-height/theme colors (dark `#0d0a0e` bg / `#e8e1d6` text, sepia `#f4ecd8`/`#3b2f22`, light `#ffffff`/`#1a1a1a`). Fixed layout via `renderer.setAttribute('zoom', 'fit-page'|'fit-width'|number)`. Dark theme on fixed layout leaves pages unfiltered. On open failure, show `Couldn't open this book: <error.message>`. Register `setActiveReader` on mount and clear it on unmount. Unmount destroys the view.
- [ ] **Step 4: Verify in dev.** `npm run dev`, download a Project Gutenberg EPUB with images (e.g. `https://www.gutenberg.org/ebooks/11.epub3.images`, *Alice's Adventures in Wonderland*) into the scratchpad, then File → Open it. Expected: the rail switches to Books, page 1 renders, and closing and reopening resumes on the same page.
- [ ] **Step 5: Verify scripts are blocked.** Clone `https://github.com/johnfactotum/epub-test` into the scratchpad, build its scripted EPUB per its README, and open it. Expected: the script-check page shows scripts did not run, and DevTools shows a CSP violation.
- [ ] **Step 6: Verify packaged.** `npm run dist:dir`. In `dist/win-unpacked/Aperture.exe`, open the EPUB and any public-domain PDF (e.g. the Gutenberg PDF of the same title). Expected: both render. If the PDF fails because PDF.js CSS `fetch` from `file://` is blocked, serve `foliate/` through the `aperture://` scheme instead (`aperture://__app__/foliate/...` mapped to `join(__dirname,'../renderer/foliate')`) and repeat. If foliate's PDF path still renders badly (blurry, or each page turn over 1 s on a 50-page PDF), switch PDF to PDF.js directly behind the same `ReaderControls`, per the spec.
- [ ] **Step 7: Run** `npm test`. Expected: PASS. **Commit** `feat(books): vendor foliate-js and render books in the canvas`

---

### Task 5: Reader keys and wheel in the Books tab

**Files:**
- Modify: `src/renderer/src/hooks/useActionRouter.ts`
- Test: `tests/renderer/actionRouter.test.tsx` (new, jsdom, real provider as in `useFileActions.test.tsx`, `readerBridge` with a fake `ReaderControls`)

**Interfaces:**
- Consumes: `getActiveReader()`, `SELECT_FILE`, `railTab`.
- Routing, placed after the `Delete`/`Ctrl+Z` block and before the `key_mappings` lookup, active only when `railTab === 'books' && currentFile?.type === 'book' && getActiveReader()`:
  `ArrowLeft`/`PageUp` → `prev`; `ArrowRight`/`PageDown`/`Space` → `next`; `Home` → `first`; `End` → `last`; `[` → `SELECT_FILE(currentIndex-1)` (wrapping as `PREVIOUS` does); `]` → `SELECT_FILE(currentIndex+1)`; wheel down/up → `next`/`prev` (keep the 90 ms throttle); Ctrl+wheel → `zoom(±1)`; left/right click on the left/right 20% of the canvas → `prev`/`next`, other clicks do nothing. These keys skip `key_mappings` entirely.

- [ ] **Step 1: Write failing tests**
  - `ArrowRight turns the page in Books`: the fake `next` is called once and `currentIndex` is unchanged.
  - `ArrowRight in Sort on a book moves to the next file`: the fake `next` is not called, `currentIndex` +1, and `railTab` is still `'sort'`.
  - `] onto an image switches back to sort`.
  - `Delete on a book in Books trashes it`: `api.file.trash` is called with the book path.
  - `keys ignored while settings open`: `ArrowRight` with `settingsOpen` gives no `next`.
- [ ] **Step 2: Run** `npx vitest run tests/renderer/actionRouter.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** the routing.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(books): route page-turn keys and wheel to the reader`

---

### Task 6: Books panel and shared queue grid

**Files:**
- Create: `src/renderer/src/components/QueueGrid.tsx`, `src/renderer/src/components/books/BooksPanel.tsx`
- Modify: `src/renderer/src/components/Inspector.tsx`, `src/renderer/src/styles/index.css`

**Interfaces:**
- `QueueGrid({ onSelect }: { onSelect: (index: number) => void })`. Move the whole thumbnail cache (state, `thumbMapRef`, `inFlightRef`, `loadGenRef`, both effects and their comments) out of `Inspector.tsx` verbatim. Inspector and BooksPanel both render it with `onSelect = i => dispatch({ type: 'SELECT_FILE', payload: i })`. Because only one panel is mounted at a time, switching tabs remounts the grid. To avoid re-decoding on every tab switch, lift the cache into a module-level `Map` keyed by `full_path`, plus the `filesToken` it was built for, and clear it when `filesToken` changes. That keeps both CLAUDE.md rules.
- BooksPanel sections (existing `.inspector-section` styling): **Book** (title, author, `xx%` or `page n / N`, current TOC label); **Contents** (nested TOC list, click → `getActiveReader()?.goTo(href)`, current item highlighted); **Reading** (reflowable: font serif/sans, size −/+, line spacing, margins, theme dark/sepia/light, spread auto/1/2; fixed layout: fit page/width, zoom −/+, spread auto/1/2). Changes write `config.utilities.books` through `window.api.config.save` + `UPDATE_CONFIG`; **Queue** (`QueueGrid`). With no book current: `No book open — pick a book or PDF from the queue.` above the Queue.

- [ ] **Step 1: Extract `QueueGrid`** with no behaviour change. Run `npm test`: PASS. Commit `refactor: extract QueueGrid from Inspector`.
- [ ] **Step 2: Add a regression test** in `tests/renderer/queueGrid.test.tsx`: `switching tabs does not refetch thumbnails` (mount, wait for `api.image.thumbnail` calls, unmount and remount with the same `filesToken`, call count unchanged) and `new filesToken refetches`. Run: PASS. Revert the module-level cache to prove the first test fails, then restore it.
- [ ] **Step 3: Build BooksPanel** and wire settings into `BookReader`.
- [ ] **Step 4: Verify in dev** with the Gutenberg EPUB: TOC jumps, every setting visibly changes the page and survives a restart, and the grid click selects files.
- [ ] **Step 5: Run** `npm test`. Expected: PASS. **Commit** `feat(books): add Books panel with contents and reading settings`

---

### Task 7: Covers in the grid, Cull/Sort cover view, Inspector info

**Files:**
- Create: `src/main/coverCache.ts`, `src/renderer/src/books/covers.ts`
- Modify: `src/main/index.ts`, `src/preload/index.ts`, `src/renderer/src/components/QueueGrid.tsx`, `src/renderer/src/components/Canvas.tsx`, `src/renderer/src/components/Inspector.tsx`
- Test: `tests/main/coverCache.test.ts`, `tests/renderer/covers.test.ts`

**Interfaces:**
- `coverCache.ts` (dir `userData/covers/`):
  ```ts
  export function coverKey(filePath: string, size: number, mtimeMs: number): string // sha1 hex
  export async function lookupCover(filePath: string): Promise<string | null>     // cached png path or null
  export async function saveCover(filePath: string, pngBase64: string): Promise<string>
  ```
  IPC `books:lookupCover`, `books:saveCover`, `books:fileInfo` (`{ size, created, format }`, with format = the uppercase extension).
- `covers.ts`: `export function ensureCover(file: FileInfo): Promise<string | null>`, a serial queue (concurrency 1). It calls `lookupCover`, and on a miss: `openBookFile` → foliate `makeBook` → `book.getCover?.()`. For PDF, render page 1 with the vendored PDF.js at a long edge of 1600 px. If there is no cover, `drawTitleCard(title, author)`: a 1000×1500 canvas in the theme background, with the title in the display font and the author below. Then canvas → PNG base64 (long edge ≤ 1600) → `saveCover`. Returns null on failure. `export function drawTitleCard(title: string, author: string): HTMLCanvasElement`.
- `QueueGrid`: for `type === 'book'`, `ensureCover(f)`, then `image.thumbnail({ filePath: coverPath, 64, 64 })` into the same path-keyed map, under the original book's `full_path`.
- Canvas (Cull/Sort, book current): show `aperture://<coverPath>` with the normal fit/zoom/pan image code. Inspector for books: name, size, format, created from `books:fileInfo`, and no histogram call.

- [ ] **Step 1: Write failing tests**
  - `coverCache.test.ts`: `same file same key`, `changed mtime new key`, `save then lookup returns path`, and `cover cache hit skips regeneration` (in `covers.test.ts`: with `lookupCover` mocked to return a path, `openBookFile` is not called).
  - `covers.test.ts`: `generateCover falls back to title card when getCover returns null` (mock the foliate book; `saveCover` called once with a base64 string) and `returns null and does not save when the book fails to open`.
- [ ] **Step 2: Run** the two files. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Verify in dev.** Open a folder with photos, the Gutenberg EPUB, a PDF and a renamed `.txt` posing as `.epub`. Expected: real covers for the first two, an empty cell for the fake one, and the Canvas cover shown in Cull/Sort. Reopening the folder shows covers immediately.
- [ ] **Step 5: Run** `npm test`. Expected: PASS. **Commit** `feat(books): show book covers in the grid and cull view`

---

### Task 8: Position follows keep/reject/undo

**Files:**
- Modify: `src/renderer/src/hooks/useFileActions.ts`
- Test: `tests/renderer/useFileActions.test.tsx`

**Interfaces:**
- After each successful `file.move` / `file.moveTo` of a `type === 'book'` file, call `window.api.books.movePosition({ from, to: res.dest /* actual path */ })`. Trash/restore: `from` original → `to` trash path, and back on undo (use the paths `trash:`/`restore` return).

- [ ] **Step 1: Write failing tests**: `position follows a kept book` (`movePosition` called with the original path and the returned dest), `undo moves it back`, and `image keep does not call movePosition`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS. **Commit** `feat(books): keep reading position when a book is moved`

---

### Task 9: Preferences toggle, Open with, docs, ship

**Files:**
- Modify: `src/renderer/src/components/preferences/tabs/GeneralTab.tsx` (next to `recursive_loading`), `register-associations.ps1`, `CLAUDE.md`

- [ ] **Step 1: Toggle.** Add `Show books & PDFs in folders` (`options.show_books`) using the existing `Toggle`. Saving reloads the current folder so the change is visible immediately.
- [ ] **Step 2: Associations.** Add `$OpenWithExtensions = @('.epub','.pdf','.mobi','.azw3','.fb2','.fbz','.cbz')`. For these, write only `OpenWithProgids`, `Applications\Aperture.exe\SupportedTypes` and `Capabilities\FileAssociations`, never `HKCU:\Software\Classes\<ext>` (default). `-Unregister` removes only what it added. Run it natively (not from the sandboxed app; see CLAUDE.md), and check that `HKCU:\Software\Classes\.pdf` (default) is unchanged and that Explorer → Open with lists Aperture for `.epub` and `.pdf`.
- [ ] **Step 3: Docs.** Add a "Books" section to `CLAUDE.md`: vendored foliate path and commit, the CSP rule and why, the Open-with-only rule, position/cover store paths, and the new test files in the Testing table.
- [ ] **Step 4: Run** `npm test`. Expected: PASS. **Commit** `feat(books): add show-books toggle and Open with registration`
- [ ] **Step 5: Ship** with `/ship-aperture`, then repeat Task 4 Steps 4 and 6 against `dist/win-unpacked/Aperture.exe`.
