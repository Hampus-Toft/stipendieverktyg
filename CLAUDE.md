# CLAUDE.md

Stipendieverktyg: a Tauri + TypeScript desktop app for a student nation
(Gästrike-Hälsinge nation, Uppsala). It **builds** fillable PDF scholarship
forms from `blankettdefinitioner.xlsx` and **imports** submitted applications
(digital, eduSign-signed, or scanned/photographed paper) into `ansokningar.xlsx`.
Full explanation: `docs/ARCHITECTURE.md`. Read it before any non-trivial change.

The app lives in `app/`. At the root, `blankettdefinitioner.xlsx` (and the same
definitions as `blanketter.json`, ADR 0015), `blanketter/`, `mallar/` and
`exempel/` are the nation's form definitions, published forms, template archive
and samples. Do not modify them by hand.

The app was ported from a Python prototype, which has been removed (it is in git
history at `1ea6255`). The app does **not** stay compatible with it: nothing has
to match the prototype's output any more (ADR 0006).

## Commands (run in `app/`)

```bash
npm test                          # all tests, ~15 s. Must pass before you finish.
npm run typecheck                 # tsc (TypeScript 7)
npm run build && npm run test:ui  # built UI and self-check page end to end in Chrome (needs /usr/bin/google-chrome or CHROME_PATH)
npm run build:selfcheck           # only the applicant self-check page, into dist-selfcheck/
npm run app:build                 # native installer (needs Rust; Linux: libwebkit2gtk-4.1-dev etc.)
npm run cli -- build <project>    # same use cases from the terminal
npm run cli -- convert <project>  # write blanketter.json from the project's workbook
```

## Architecture rules (enforced by `test/architecture.test.ts`)

Ports and adapters. Keep it that way; the owner chose it so any dependency can be
replaced by rewriting one adapter.

- `src/kernel/` imports **nothing** outside `src/kernel/`: no npm packages, no Node, Tauri or DOM APIs.
- Every library is used only inside `src/adapters/<library>/`, behind a port in
  `src/kernel/ports/` (**one port per file**, re-exported from `ports/index.ts`).
- Adapters import only `kernel/ports`, `kernel/model`, their own library, and
  `adapters/shared/`. Never another adapter.
- Only the three composition roots instantiate adapters: `src/composition/tauri.ts`
  (app), `src/composition/node.ts` (Node: CLI, tests) and `src/composition/selfcheck.ts`
  (applicant self-check page, ADR 0011: only the ports that read files, no OpenCV,
  zxing or ExcelJS). Swapping a library = new adapter + contract test line + one
  line in each composition root that uses it.
- Adapters **report facts**; the kernel **decides** (e.g. `PkijsSignatureInspector`
  reports `intact`/`coversWholeFile`; `kernel/import/signatures.ts` decides "OK").
- Library quirks are fixed **inside the adapter**, never leaked to the kernel.

### Adding or replacing an adapter

1. Implement the port in `src/adapters/<library>/`.
2. Add a line to `test/adapters/contracts.test.ts` calling the port's
   `…Contract` from `test/contracts/contracts.ts`. New port? Write its contract there too.
3. Wire it in **every** composition root that uses the port. Run `npm test` and `npm run test:ui`.

## Invariants: do not break

- **Moving any field changes the version code of that form**, which is expected
  only when the definitions or the layout change. Forms the app has already built
  stay readable because their entries stay in `mallar/index.json`.
- **`mallar/index.json` entries are never deleted** (old forms must stay readable).
  Only add optional keys (as `scan` was), so older entries still load.
- **Scan marks** (`kernel/model/scanMarks.ts`) stay ≥ 8 mm from the paper edge and
  never overlap content (`test/kernel/scanMarks.test.ts`). They must not move fields.
- **Works offline.** Never load anything from the network at run time. Bundle
  assets with Vite `?url` imports (pdf.js worker, zxing `.wasm`).
- **The review workbook is edited in place.** Never overwrite the committee's
  columns (review status, reviewer, comment) or duplicate rows on re-import.
  Columns are found by their header text, so a workbook keeps the language it was
  created in (`workbookLanguage()` in `kernel/import/reviewBook.ts`).

## Conventions

- **Language:** code, comments, identifiers, keys and developer docs in English.
  Identifiers, file names and keys use only ASCII letters and digits.
  English is the source language. **Every user-facing text** (window, log,
  warnings, `UserError` messages, review workbook sheets and columns) lives in
  `app/src/locales/en.json` (write it first) and `sv.json` (translate it in the
  same change), plain and friendly, saying what to do. The code names a text only
  by its key, `<procedure>-<window>-<element>-<name>`, e.g.
  `build-main-button-buildForms`; the kernel returns `msg(key, params)` and the
  edges translate. Never build a sentence from pieces; use one key with
  `{placeholders}`. Swedish is the default language. Data from the user's files
  (the definitions workbook's own words, document keywords, test data) is
  written as itself, å, ä and ö included. `test/locales.test.ts` enforces all of
  this. Why: ADR 0004 (`docs/explanation/decisions/0004-english-source-language.md`).
- **Encoding:** every text file is UTF-8 without a byte order mark, with LF line
  endings (`.editorconfig`, `.gitattributes`). `test/encoding.test.ts` fails on a
  file saved in another encoding (Windows-1252, UTF-16). Why: ADR 0007.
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
  Lay out lists so adding an item changes one line: a list written over several
  lines (array, object, parameters, arguments, imports, generics, enum,
  `tsconfig.json`, `Cargo.toml`) ends with a comma after its last item; a data
  list (array, object, import/export list, destructuring) with more than 3 items
  has one item per line, the first included (no `[{`). JSON cannot take the
  comma, so translation keys stay sorted instead. `test/listLayout.test.ts`, `test/locales.test.ts`
  and `cargo fmt --check` (CI) enforce it. Why: ADR 0009.
- Pin a dependency exactly when it is a pre-release (OpenCV.js is pinned).

## Pitfalls already solved (don't reintroduce)

- **ExcelJS cannot read `blankettdefinitioner.xlsx`** (comment parts stored with
  absolute paths). Reading uses `read-excel-file`; ExcelJS is used only to write
  the review workbook.
- **pdf.js drops text outside the page box.** The text adapter reads from a copy
  with enlarged boxes (`withEnlargedPageBoxes`), needed for overflowing text in flattened fields.
- **PDFKit's form helpers write no appearances and no `MaxLen`.** The PDFKit
  renderer writes field dictionaries and appearances itself. Keep `font: null`
  (the browser build has no Helvetica) and the `CIDSet` workaround (veraPDF
  rejects it). Measure text with `PdfKitTextMetrics` (same font, same call as drawing).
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

`app/test/fixtures/`: `blankettdefinitioner.xlsx` (and `blanketter.json`), sample applications in
`exempel/HT26/inkommet/` (signed and flattened, unsigned, missing witness,
misspelled witness, overflow, invalid personnummer). They were filled in on
older form versions, whose entries are in `test/fixtures/mallar/index.json`;
tests copy it into the project before building.

## Before you finish

1. `npm run typecheck && npm test` pass.
2. UI or composition changed → `npm run build && npm run test:ui`.
3. Rust/Tauri config changed → `npm run app:build` (or `cargo check` in `src-tauri/`).
4. Docs updated (banners, TSDoc, `docs/ARCHITECTURE.md`).
5. Git: default branch is `main`. Work on a feature branch, small focused commits.
