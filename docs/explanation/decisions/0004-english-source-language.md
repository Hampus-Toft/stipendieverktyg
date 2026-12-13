# ADR 0004: English as the source language, with translation files

- **Status:** Accepted; "ASCII-only" in point 1 superseded by [ADR 0007](0007-utf8-source-files.md)
- **Date:** 2026-12-10
- **Decided by:** Hampus Toft
- **Difficulty:** ●●○○○ 2/5
- **Issue:** #24

> **In plain words:** In a cloakroom you get a ticket, not your coat. The code works the same way. It never holds the sentence the user reads, only a ticket (a *key*) such as `build-main-button-buildForms`. The translation file is the cloakroom: hand it the ticket and you get back "Build forms" in English or "Bygg blanketter" in Swedish.

## Context

When this ADR was written (2026-12-10), the rule was "all user-facing text in Swedish", and the Swedish text was written straight into the code: about 15 files in `app/src/` contained Swedish strings, such as warnings, Excel column names, button texts and signature statuses, and a few identifiers were Swedish (`namn`, `tid`).

Characters outside ASCII (å, ä, ö) are a classic source of encoding errors. An editor, terminal or Windows tool that saves a file in the wrong encoding silently turns `ä` into `Ã¤`. Swedish in the code also makes it harder to read for a maintainer who doesn't speak Swedish, and it rules out an English version of the app.

## Decision

1. **All code is English and ASCII-only.** This covers identifiers, comments, file names, test names and translation keys.
2. **English is the source language.** Every text a user can see is written first in `app/src/locales/en.json`, and its Swedish translation goes in `app/src/locales/sv.json` in the same PR. Å, ä and ö appear only in `sv.json` and in data owned by the users, such as the form definitions workbook and test fixtures.
3. **The code refers to texts only by key**, in the format `<procedure>-<window>-<element>-<name>`. The first three parts say *where* the text is shown; the last describes the text itself. Each part is ASCII letters and digits, with camelCase inside a part, so a key always splits into exactly four parts.

   | Part | Meaning | Values (extend when needed) |
   |---|---|---|
   | procedure | what the user is doing | `project`, `build`, `import`, `scan`, `settings`, `common` |
   | window | where the text appears | `main`, `dialog`, `log`, `workbook`, `pdf` |
   | element | kind of text | `heading`, `label`, `button`, `text`, `tooltip`, `warning`, `error`, `column`, `sheet` |
   | name | short English description | `chooseTermFolder`, `invalidCheckDigit` |

   | Key | `en.json` | `sv.json` |
   |---|---|---|
   | `build-main-button-buildForms` | Build forms | Bygg blanketter |
   | `import-log-warning-invalidCheckDigit` | Personal identity number: wrong check digit | personnummer: fel kontrollsiffra |
   | `import-workbook-column-reviewStatus` | review | granskning |
   | `common-dialog-error-fileOpenInExcel` | {file} is open in Excel. Close it and try again. | {file} är öppen i Excel. Stäng den och försök igen. |

4. **The kernel returns messages, not sentences**, as `{ key, params }`. A small, pure kernel function `translate(catalog, key, params)` fills in `{placeholders}`. The composition roots load the catalog for the chosen language. No i18n library is needed for two languages, and the built-in `Intl` covers plurals or dates if they are ever needed.
5. **Swedish stays the default** for the committee, with a setting to switch to English.
6. **A project records its review-workbook language once**, when the workbook is created. The app finds the committee's columns by header text, so switching language between imports must not rename them.
7. Text files are UTF-8 without BOM, with LF line endings (`.editorconfig`, `.gitattributes`).

```mermaid
flowchart TD
    K["Kernel decides what happened"] --> M["Message<br/>key: import-log-warning-invalidCheckDigit<br/>params: {}"]
    M --> T["translate(catalog, key, params)"]
    EN["en.json (source)"] --> T
    SV["sv.json"] --> T
    T --> O["Window, Excel workbook or log<br/>shows the sentence"]
    X["Swedish text written in .ts files"] -. "removed" .-> K
    classDef new fill:#dff0d8,stroke:#05603a;
    classDef gone fill:#ffd7d7,stroke:#b42318,stroke-dasharray: 5 4;
    class M,T,EN,SV new;
    class X gone;
```

## Consequences

- Source files can no longer be broken by encoding problems, and every line of code is readable without Swedish.
- Tests check keys, not wording, so improving a text never breaks a test.
- One test file will enforce the rule. It checks that every key has the four-part format, that `sv.json` has exactly the keys and `{placeholders}` of `en.json`, that every key used in code exists and none are unused, and that `app/src` and `app/test` (except `locales/` and fixtures) are ASCII-only.
- Converting the existing strings is a separate, behaviour-neutral code change, done one area per PR. The suggested order:
  1. `.gitattributes` and `.editorconfig`
  2. `translate()` with the catalogs and their test
  3. the UI
  4. import warnings
  5. workbook columns and the build texts
  6. the ASCII-only test
  7. the language rule in `CLAUDE.md`
- This supersedes the "all user-facing text in Swedish in the code" convention in `CLAUDE.md`. That file is updated when the conversion lands.
