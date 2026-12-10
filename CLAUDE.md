# CLAUDE.md

Stipendieverktyg: a Tauri + TypeScript desktop app for a student nation
(Gästrike-Hälsinge nation, Uppsala). It **builds** fillable PDF scholarship
forms from `blankettdefinitioner.xlsx` and **imports** submitted applications
(digital, eduSign-signed, or scanned/photographed paper) into `ansokningar.xlsx`.
Full explanation: `docs/ARCHITECTURE.md`. Read it before any non-trivial change.

The app lives in `app/`. At the root, `blankettdefinitioner.xlsx`, `blanketter/`,
`mallar/` and `exempel/` are the nation's form definitions, published forms,
template archive and samples. Do not modify them by hand.

The app was ported from a Python prototype. The prototype has been removed from
the tree; it is still in git history (`git show 1ea6255:verktyg/bygg.py`).

## Commands (run in `app/`)

```bash
npm test                          # all tests, ~15 s. Must pass before you finish.
npm run typecheck                 # tsc (TypeScript 7)
npm run build && npm run test:ui  # built UI end to end in Chrome (needs /usr/bin/google-chrome or CHROME_PATH)
npm run app:build                 # native installer (needs Rust; Linux: libwebkit2gtk-4.1-dev etc.)
npm run cli -- build <project>    # same use cases from the terminal
npx vitest run test/parity        # quickest check that forms/results still match the Python tool
```

## Architecture rules (enforced by `test/architecture.test.ts`)

Ports and adapters. Keep it that way; the owner chose it so any dependency can be
replaced by rewriting one adapter.

- `src/kernel/` imports **nothing** outside `src/kernel/`: no npm packages, no Node, Tauri or DOM APIs.
- Every library is used only inside `src/adapters/<library>/`, behind a port in
  `src/kernel/ports/` (**one port per file**, re-exported from `ports/index.ts`).
- Adapters import only `kernel/ports`, `kernel/model`, their own library, and
  `adapters/shared/`. Never another adapter.
- Only `src/composition/tauri.ts` (app) and `src/composition/node.ts` (Node: CLI,
  tests) instantiate adapters. Swapping a library = new adapter + contract test
  line + one line in each composition root.
- Adapters **report facts**; the kernel **decides** (e.g. `PkijsSignatureInspector`
  reports `intact`/`coversWholeFile`; `kernel/import/signatures.ts` decides "OK").
- Library quirks are fixed **inside the adapter**, never leaked to the kernel.

### Adding or replacing an adapter

1. Implement the port in `src/adapters/<library>/`.
2. Add a line to `test/adapters/contracts.test.ts` calling the port's
   `…Contract` from `test/contracts/contracts.ts`. New port? Write its contract there too.
3. Wire it in **both** composition roots. Run `npm test` and `npm run test:ui`.

## Invariants: do not break

- **Version codes and field positions must match the Python prototype.**
  `test/parity/build.parity.test.ts` must stay green. The layout engine
  (`kernel/build/layoutEngine.ts`) is a line-by-line port of reportlab-based
  Python. Do not "clean up" its arithmetic. `versionHash.ts` reproduces Python's
  `json.dumps` int/float formatting (`PyNum`). Moving any field changes the code
  of that form, which is expected only when the definitions change.
- **Import results must match the prototype** (`test/parity/import.parity.test.ts`):
  same sheets, columns, values, warning texts and warning order.
- **`mallar/index.json` entries are never deleted** (old forms must stay readable).
  Its format is shared with the Python tool; only add optional keys (as `scan` was).
- **Scan marks** (`kernel/model/scanMarks.ts`) stay ≥ 8 mm from the paper edge and
  never overlap content (`test/kernel/scanMarks.test.ts`). They must not move fields.
- **Works offline.** Never load anything from the network at run time. Bundle
  assets with Vite `?url` imports (pdf.js worker, zxing `.wasm`).
- **The review workbook is edited in place.** Never overwrite the committee's
  columns (review status, reviewer, comment) or duplicate rows on re-import.
  Columns are found by their header text, so a workbook keeps the language it was
  created in (`workbookLanguage()` in `kernel/import/reviewBook.ts`).

## Conventions

- **Language:** code, comments, identifiers, keys and developer docs in English,
  **ASCII only** (no a-ring, a-umlaut or o-umlaut: they cause encoding errors).
  English is the source language. **Every user-facing text** (window, log,
  warnings, `UserError` messages, review workbook sheets and columns) lives in
  `app/src/locales/en.json` (write it first) and `sv.json` (translate it in the
  same change), plain and friendly, saying what to do. The code names a text only
  by its key, `<procedure>-<window>-<element>-<name>`, e.g.
  `build-main-button-buildForms`; the kernel returns `msg(key, params)` and the
  edges translate. Never build a sentence from pieces; use one key with
  `{placeholders}`. Swedish is the default language. Data from the user's files
  (the definitions workbook's own words, document keywords, test fixtures) may
  contain other letters: write them as `\u00e4`-style escapes in code.
  `test/locales.test.ts` enforces all of this.
- **Errors:** `UserError(msg(...))` for anything the user can fix (translated and shown verbatim);
  adapters throw `FileBusyError` when Excel holds a file.
- **Documentation is mandatory** (enforced by `test/documentation.test.ts`):
  - every `src/` file starts with a banner, exactly in this shape:
    ```ts
    /**
     * # Name - Kind (Port | Adapter for the `X` port | Kernel logic (...) | Use case | Model | Composition root | User interface | Utility | ...)
     *
     * **What it does:** … (plain language a non-programmer understands)
     * **Why it is a port / exists / this library:** …
     * **What you will find here:** {@link …}
     *
     * @packageDocumentation
     */
    ```
  - every export, public method and interface member gets a TSDoc comment
    (`@param`, `@returns`, `@throws`, `@remarks`, `@example` where useful); VS Code
    shows these on hover. Adapter methods may stay uncommented; they inherit the
    port's text. Do not use `{@inheritDoc}`.
  - when behaviour, a dependency or a decision changes, update
    `docs/ARCHITECTURE.md` (sections 8–10, 13–14) in the same change.
- Formatting: 2 spaces, double quotes, semicolons, lines ≲ 140 characters.
- Pin a dependency exactly when it is a pre-release (OpenCV.js is pinned).

## Pitfalls already solved (don't reintroduce)

- **ExcelJS cannot read `blankettdefinitioner.xlsx`** (comment parts stored with
  absolute paths). Reading uses `read-excel-file`; ExcelJS is used only to write
  the review workbook.
- **pdf.js drops text outside the page box.** The text adapter reads from a copy
  with enlarged boxes (`withEnlargedPageBoxes`), needed for overflowing text in flattened fields.
- **pdf-lib's `widthOfTextAtSize` applies kerning** that its drawing does not.
  Measure with `@pdf-lib/standard-fonts` glyph widths (`StandardFontMetrics`).
- **OpenCV.js module is a thenable.** Never `await import("@techstark/opencv-js")`
  or return the module from an async function. Use `opencvModule.ts` (app) or
  `nodeLoader.ts` (Node); loaders return `{ cv }`.
- **OpenCV's QR decoder is too weak** for photos; QR reading is the separate
  `QrCodeReader` port (zxing-wasm). The scan reader straightens the page first,
  then reads a high-resolution warp of the QR area.
- **zxing-wasm fetches its `.wasm` from a CDN by default.** Always pass the bundled file.
- **Scripts run by `tsx` must pass browser-side code to Playwright as strings**
  (tsx injects a `__name` helper that does not exist in the page).
- **Tauri fs scope:** folder dialogs use `recursive: true`, and the
  `persisted-scope` plugin remembers grants; otherwise folders outside `$HOME` fail after restart.

## Test data

`app/test/fixtures/`: `blankettdefinitioner.xlsx`, sample applications in
`exempel/HT26/inkommet/` (signed and flattened, unsigned, missing witness,
misspelled witness, overflow, invalid personnummer), and the Python reference
output in `reference/`. The references were made by the Python prototype and are
frozen; never regenerate them from this app. If they ever must be remade, check out
the prototype from git history (`git checkout 1ea6255 -- verktyg`) and run
`python verktyg/bygg.py` / `python verktyg/importera.py <term>`.

## Before you finish

1. `npm run typecheck && npm test` pass.
2. UI or composition changed → `npm run build && npm run test:ui`.
3. Rust/Tauri config changed → `npm run app:build` (or `cargo check` in `src-tauri/`).
4. Docs updated (banners, TSDoc, `docs/ARCHITECTURE.md`).
5. Git: default branch is `main`. Work on a feature branch, small focused commits.
