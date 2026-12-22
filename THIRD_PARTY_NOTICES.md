# Third-party notices

## foliate-js
Vendored at `src/renderer/public/foliate/` from https://github.com/johnfactotum/foliate-js
at commit `78914aef4466eb960965702401634c2cb348e9b1`. MIT License — full text in
`src/renderer/public/foliate/LICENSE`. Copyright (c) 2022 John Factotum.

Removed from the vendored copy: the demo reader (`reader.html`, `reader.js`, `ui/`),
tests, build tooling and source maps.

### Bundled with foliate-js
- **PDF.js** 5.5.207 (`vendor/pdfjs/`) — Apache License 2.0, Mozilla Foundation.
  `pdf.mjs` and `pdf.worker.mjs` are replaced with the **legacy** build from
  `pdfjs-dist@5.5.207`: the modern build calls `Uint8Array.prototype.toHex`, which
  Electron 33's Chromium (130) does not have.
- **zip.js** (`vendor/zip.js`) — BSD 3-Clause License, Gildas Lormeau.
- **fflate** (`vendor/fflate.js`) — MIT License, Arjun Barrett.

## Fonts
Bundled at `src/renderer/src/assets/fonts/`, both under the SIL Open Font License 1.1 (https://openfontlicense.org).

- **Averia Serif Libre** — Copyright (c) 2011, Dan Sayers.
- **Figtree** — Copyright 2022 The Figtree Project Authors (https://github.com/erikdkennedy/figtree).
