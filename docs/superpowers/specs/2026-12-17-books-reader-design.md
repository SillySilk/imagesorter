# Books tab — EPUB / PDF reader — design

Date: 2026-12-17
Status: awaiting approval

## Intent

Aperture is the user's main viewing app, not only a culling tool. They want to open
books and documents in it instead of keeping a separate reader. They have run into one
EPUB so far and don't yet know what kinds of books they will read, so the reader has
to handle both kinds well:

- **reflowable** books: text that wraps to the window (novels, articles)
- **fixed-layout** books: pages that are pictures (comics, manga, photo books, PDFs)

## Goals

1. A third rail button, **Books**, beside Cull/Sort and Utilities, with reading controls.
2. Open EPUB and PDF. Because the engine supports them at no extra cost, also open
   MOBI, AZW3 (Kindle, non-DRM), FB2 and CBZ.
3. Books show up in the Cull/Sort grid as their **cover** thumbnail when they sit in an
   opened folder alongside photos. Selecting one opens it for reading. A Preferences
   switch, **"Show books & PDFs in folders"** (default **on**), hides them from folder
   scans for book-free culling (user's decision). A book opened directly (File → Open,
   Open with) still opens even with the switch off.
4. Books can be opened directly with File → Open, by passing the file on the command
   line, and through Windows "Open with".
5. Reading position is remembered per book, so reopening a book resumes where the
   user stopped.

## Non-goals

- DRM-protected books (Kindle store, Adobe DRM). They fail with a clear message.
- Annotation, highlighting, bookmarks beyond "resume position", text-to-speech,
  dictionary lookup. Can come later.
- A separate library/collection manager. The folder is the library, as with photos.
- Editing PDFs or filling PDF forms.

## Anti-goals (would count as failure even if it technically works)

- Breaking culling. Arrow keys, wheel, keep/reject/Delete/Ctrl+Z in Cull/Sort must
  behave exactly as today for photos and videos.
- Taking over the user's default PDF or EPUB app. Aperture is **offered** in
  "Open with". It must not set itself as the default for `.pdf`/`.epub` (see
  Constraints: the current association script does exactly that for every extension
  it lists).
- Fake support. A book that can't be opened shows an error saying so. No blank
  frame, no placeholder cover pretending to be the real one.
- Loading a whole folder's books into memory just to draw the grid.

## Constraints (from the existing code)

- **Layout.** `App.tsx` renders Rail | Canvas | right panel. Today the rail tab only
  swaps the right panel (`Inspector` vs `UtilitiesPanel`). The Canvas swaps its own
  content to `CinemaPlayer` when the current file is a video (`isVideo` in
  `Canvas.tsx`). Books follow the same pattern.
- **File list.** `scanner.ts` classifies files as `'image' | 'video'`. Add `'book'`.
  `filterByTypes` always lets videos through regardless of the user's saved
  `file_types` list. Books need the same pass-through, governed by the new
  "Show books & PDFs in folders" setting rather than by `file_types`. Otherwise existing
  configs, which list only image extensions, would hide every book.
- **Command-line / Open with.** `MEDIA_EXTS` in `src/main/index.ts` gates which files
  `extractFilePath` accepts. Book extensions must be added.
- **Serving files.** Files reach the renderer over the `aperture://` protocol. Images
  are served from an in-memory buffer **on purpose**: a lingering file handle makes a
  cross-volume keep move fail with EPERM. Book files must also be served without
  holding the file open, so keep/reject/Delete on a book still works.
- **Thumbnail grid** (`Inspector.tsx`). Its cache is keyed by `full_path` and reset only
  on `filesToken`. Both rules are there because of real bugs (see CLAUDE.md). Cover
  thumbnails must go into the same path-keyed cache and follow the same rules. Today
  the loader only requests thumbnails for `type === 'image'`.
- **Keyboard and wheel** (`useActionRouter`). Keys are global; wheel and click are
  scoped to the canvas. `Delete` and `Ctrl+Z` are hard-wired above the mapping
  lookup and must keep working on a book file (it's a file like any other).
- **File associations** (`register-associations.ps1`). The script sets
  `HKCU\Software\Classes\<ext>` (default) to Aperture's ProgId for every listed
  extension, which makes Aperture the default handler. For book and PDF extensions
  it must only add Aperture to `OpenWithProgids`, `SupportedTypes` and
  `Capabilities\FileAssociations`, and must not set the class default. The handler
  must stay the real exe (`dist\win-unpacked\Aperture.exe`), per CLAUDE.md.
- **Config** (`config.ts`) has a schema version and migration (`migrate`, tested in
  `tests/main/config.test.ts`). New settings need defaults that a migration fills in
  for existing configs.
- **No fallbacks or placeholders** (user's global rule).

## Approaches

| | Approach | Trade-off |
|---|---|---|
| **A (picked)** | **foliate-js**: the reading engine from the Foliate e-reader, vendored into the renderer. | One engine for EPUB, MOBI, AZW3, FB2, CBZ and PDF (PDF through Mozilla PDF.js). Handles reflowable and fixed-layout well. Not published on npm, so it is vendored, with thinner docs. Its PDF support is labelled experimental. |
| B | epub.js | Best documented. EPUB only, weaker on fixed layout, maintenance has slowed. PDF would need a second engine with different controls. |
| C | Build our own | Weeks of work to reach what A gives. Rejected. |

The user picked A after hearing that it gives the most formats, which matches
"versatile". They then raised PDF, which A covers.

**PDF caveat (agreed with the user):** if foliate-js's PDF path turns out rough
(rendering, zoom, speed), wire Mozilla PDF.js directly behind the same Books controls.
To the user it looks identical. This is a planned alternative, not a runtime fallback.
Pick one path per format at build time.

## How it behaves (decided)

**Entering a book**
- Whenever the current file is a book, the Canvas shows it (as video shows
  `CinemaPlayer`). Unlike video, this is **not** tied to the cinema `auto_switch`
  setting: books always show. *(Builder's call.)*
- Only a **deliberate pick** switches the rail to Books: clicking a book in the grid,
  File → Open, the command line / Open with. Arrowing onto a book in Cull/Sort never
  switches tabs, so culling never stalls on a book. *(Builder's call.)*

**Books tab (right panel)** — reader controls, with the same Queue grid as the
Inspector at the bottom so you can still click to another file. The grid becomes
a shared component, keeping the path-keyed cache and `filesToken` reset rules in
one place. *(Builder's call.)*
- Book title, author, and progress (percent / page x of y).
- Table of contents, where clicking a chapter jumps to it.
- For reflowable books: font size, line spacing, margins, font (serif/sans), and
  page theme (dark — matches Aperture, sepia, light). One-page vs two-page spread.
- For fixed-layout books / PDF: fit width / fit page, zoom, one-page vs two-page spread.
- With no book open, the panel says so.

**Controls while the Books tab is active and a book is showing**
- ← / → and the wheel turn pages. Clicking the left/right edge of the page turns pages.
- PageUp/PageDown and Home/End: previous/next page and start/end.
- Ctrl+wheel zooms (fixed layout) or changes font size (reflowable).
- Getting to the next/previous **file** in the folder: a dedicated key pair (proposed
  `[` and `]`), plus clicking the grid. These go to the next *file*, not the next book.
  If that file is a photo or video, the rail switches back to Cull/Sort.
  *(Builder's call.)*

**While the Cull/Sort tab is active and the current file is a book**
- Culling works on it exactly as on a photo: arrows move between files, keep/reject
  move the book file, Delete trashes it, Ctrl+Z restores it. The Canvas shows the
  book's **cover** (static, not a live reader) and does not read or change its resume
  position. *(Builder's call.)*

**Other**
- Resume position is stored per book (keyed by full path) and restored on open. It
  follows the book when keep/reject/undo moves it. Reading settings (font, theme…) are
  global, not per book. *(Builder's call.)*
- Inspector "File" section shows name, size and format for books. No histogram.
- Opening fails (DRM, corrupt file): the Canvas shows a plain message saying the book
  couldn't be opened and why.

## Left to the builder

- Where cover thumbnails are produced: in the renderer with foliate-js
  (`book.getCover()`, or page 1 of a PDF via PDF.js) or in the main process. Either
  way they go into the existing path-keyed thumbnail cache and are loaded in small
  batches like image thumbnails.
- Where resume positions persist (config vs. a small JSON under `%APPDATA%\aperture`).
  A separate file is probably better, so the config doesn't grow with every book.
- How foliate-js is vendored (pinned commit, location under `src/renderer`), and its
  licence notice (MIT) in the repo.
- Exact control layout and styling, matching the existing dark/vintage theme.
- The final key choice for next/previous file inside Books, if `[` / `]` clash with
  anything in `key_mappings`.
- Manual verification (user's decision): test with a public-domain EPUB (e.g. from
  Project Gutenberg, with images). No other sample files are required. Other formats
  only need to open without error; if foliate-js's PDF path fails that, switch PDF to
  PDF.js directly.
- Tests: scanner classification and pass-through, `extractFilePath` accepting book
  extensions, config migration for new settings, resume-position store round trip,
  and the action router not turning pages in Cull/Sort. Follow the repo's
  regression-guard practice (reintroduce the bug, confirm the test fails).
