# ADR 0015: Edit the forms in the app, stored as one JSON file

- **Status:** Accepted
- **Date:** 2026-12-17
- **Decided by:** Hampus Toft
- **Difficulty:** ●●●●○ 4/5 (the editor itself is 3/5; replacing the definitions workbook everywhere it is read is the hard part)
- **Issue:** #133
- **Supersedes:** none

> **In plain words:** Changing a form used to be like writing a recipe in a secret code on paper, posting it to the kitchen, and tasting the dish to find out you misspelled "salt". The form designer is a recipe app: you pick ingredients from a list, it warns you about mistakes while you type, and a photo of the finished dish updates as you write.

## Context

When this ADR was written (2026-12-17), every form was described in
`blankettdefinitioner.xlsx` in the project folder: a sheet **Blanketter** with
one row per form, the sheets **Gemensamt** (shared texts), **Stipendier** and
**Dokumenttyper** ([ADR 0012](0012-scholarship-requirements-in-definitions.md)),
and one sheet per form with one row per line. A `typ` column held Swedish
keywords (`fält`, `siffror`, `stipendielista`, ...), choices were separated by
semicolons, and a "Läs mig" sheet explained the rules.

Changing a form meant: edit in Excel, save, close Excel (the app cannot read a
locked file), press *Build forms*, read the error list ("ansokan row 14: unknown
type 'fätl'"), open the PDF to see the result, and go back to Excel. Mistakes
were found only at build time, and there was no preview. The people who
maintain the forms change every year or two, and the workbook's mini-language
was the hardest part of the app to hand over.

The workbook also tied the app to a spreadsheet library: `read-excel-file`
behind the `SpreadsheetReader` port, used for nothing else (ExcelJS cannot read
this file and only writes the review workbook).

Constraints that mattered:

- The app had no users yet and nothing was published, so no backwards
  compatibility was needed with the workbook or with forms built from it.
- The app must work offline and keep personal data on the committee's computer.
- Automatic layout keeps the forms consistent, accessible
  ([ADR 0013](0013-tagged-forms-with-pdfkit.md)) and readable by the scanner.
  Free positioning on the page would break that.
- The kernel must stay free of libraries (ports and adapters).

## Decision

We will replace the definitions workbook with a form designer inside the app
and one JSON file in the project folder.

1. **One file, in the project folder.** The definitions are stored in
   `blanketter.json` next to `blanketter/` and `mallar/`, so they travel with
   the project (a shared drive, git) like everything else. It is UTF-8 with LF
   line endings, indented, with keys in a fixed order, so a change shows up as a
   small readable diff. It starts with a `schemaVersion` number.
2. **A typed model in the kernel.** `kernel/model/formDefinition.ts` describes
   the file: forms, rows, shared texts, scholarships and document kinds. Row
   types are English identifiers (`text`, `digits`, `date`, `amount`,
   `checkbox`, `choice`, `heading`, ...), as ADR 0004 requires for our own
   names; the designer shows them translated. Choices are lists, not
   semicolon-separated text. Reading the file *parses* it into the model and
   rejects anything that does not fit, with a message that says where.
3. **No new port for storage.** JSON needs no library, so the kernel reads and
   writes the file through the existing `FileSystem` port.
4. **Problems are tied to a row.** Validation returns
   `{ formId, row, field, message }` instead of a list of sentences. The same
   data drives the designer's inline errors, the build error list and the CLI.
   The build button is disabled while a form has a problem.
5. **The preview is a real build of one form.** Editing a row rebuilds only
   that form in memory with the existing `PdfFormRenderer`, and the existing
   `PdfPageRasterizer` draws its pages. The preview can never differ from the
   printed form, and no second renderer has to be kept in step. If this is
   slower than 300 ms for the largest form, a lighter preview gets its own ADR.
6. **Row-based editing, not drawing.** The designer lists the rows of a form,
   with a type drop-down, Swedish and English text side by side, reordering,
   duplicating and undo. It never places anything freely on the page.
7. **Excel is converted once, then dropped.** A one-time conversion turns the
   nation's workbook (and the template a new project starts from) into
   `blanketter.json`. Then building reads only the JSON file, and the
   `SpreadsheetReader` port, its adapter and the `read-excel-file` dependency
   are removed. Forms can no longer be built from an Excel workbook. This
   concerns only the form definitions: importing applications into the review
   workbook `ansokningar.xlsx` (ExcelJS), which the committee uses at its
   meetings, stays as it is.
8. **Behind a feature toggle until done.** All of this stays behind the toggle
   `formDesigner`, off by default, until the designer can do everything the
   workbook could (CONTRIBUTING.md, section 4).

```mermaid
flowchart TD
    UI["Form designer<br/>(user interface)"] --> M["Form definition model<br/>kernel/model"]
    UI --> V["validateForm<br/>problems tied to rows"]
    UI --> P["Preview: build one form<br/>PdfFormRenderer + PdfPageRasterizer"]
    M <--> F["blanketter.json<br/>in the project folder"]
    B["Build forms"] --> M
    X["blankettdefinitioner.xlsx"] -. "converted once,<br/>then removed" .-> F
```

## Consequences

- A new committee member can change a form without learning the workbook's
  rules, and sees mistakes and the result while typing.
- The "close Excel first" error and the `read-excel-file` dependency go away.
  One less third-party package is one less supply-chain risk.
- The kernel gets typed definitions instead of string maps, so the layout
  engine and validation can be tested on their own terms.
- People who liked editing in a spreadsheet lose that option. The JSON file can
  still be read and edited in any text editor, and the build validates it.
- The window grows a second view, which is more user interface code to
  maintain than the three-card window had.
- Version codes keep their meaning: moving a field still changes the form's
  version code, and old entries in `mallar/index.json` are kept.
- Not decided here: replacing version-code hashes with a stable form id and
  revision number. That would need its own ADR.
