# Stipendieverktyg — how it works and why it is built this way

This document explains the program to anyone who has to understand, maintain or
replace it later, including readers who do not write code. The first half (up
to *How the code is organised*) needs no programming knowledge.

**Contents**

1. [In one minute](#1-in-one-minute)
2. [The problem](#2-the-problem)
3. [What the program does](#3-what-the-program-does)
4. [Words used in this document](#4-words-used-in-this-document)
5. [How the code is organised](#5-how-the-code-is-organised)
6. [How each job works, step by step](#6-how-each-job-works-step-by-step)
7. [Files and formats](#7-files-and-formats)
8. [Ports and adapters: the full list](#8-ports-and-adapters-the-full-list)
9. [Third-party packages and the problems they solve](#9-third-party-packages-and-the-problems-they-solve)
10. [Decisions, and the reasons behind them](#10-decisions-and-the-reasons-behind-them)
11. [Testing](#11-testing)
12. [Building and releasing](#12-building-and-releasing)
13. [Maintenance guide](#13-maintenance-guide)
14. [Known limitations](#14-known-limitations)

---

## 1. In one minute

Stipendieverktyg is a desktop app for Windows, Mac and Linux. It does two jobs
for a student nation's scholarship committee:

1. **Builds the application forms.** From one Excel workbook the nation creates
   fillable PDF forms, in Swedish and English, to publish on its website.
   Applicants fill them in on a computer and sign them with eduSign.
2. **Reads the applications.** It reads every submitted form (and its
   attachments) into one Excel workbook. It checks signatures, personal identity
   numbers and missing attachments, and lists everything a person must look at.

A backup for **paper copies**: every printed page carries corner markers and a
small QR code. A scan or phone photo of a paper form can therefore be
straightened and recognised, and its ticked boxes read automatically.

The program is built so that **every library that does real work (PDF, Excel,
signatures, image processing) can be replaced without touching the rest of the
code** (see [section 5](#5-how-the-code-is-organised)).

## 2. The problem

Applications used to arrive as printed PDFs filled in by hand. That caused three
problems:

- **Hard to read.** Handwriting is often unclear.
- **Slow to process.** Someone had to type every application into a spreadsheet.
- **Hard to check.** Were all witnesses' signatures there? Was the personal
  number valid? Was the transcript attached? Each check was done by hand.

The goal: a digital-only application that is easy to fill in for anyone,
regardless of technical skill, and that a machine can read straight into Excel.

## 3. What the program does

```mermaid
flowchart LR
  subgraph Nation["The nation"]
    D["blankettdefinitioner.xlsx<br/>(texts and questions)"]
    R["ansokningar.xlsx<br/>(review workbook)"]
  end
  subgraph App["Stipendieverktyg"]
    B["Build forms"]
    I["Read applications"]
  end
  subgraph Applicant["Applicant"]
    F["Fills in the PDF<br/>on a computer"]
    S["Signs with eduSign<br/>(+ witnesses)"]
    P["…or prints, fills in<br/>by hand, photographs"]
  end
  D --> B -->|"PDFs on the website"| F --> S -->|"files in inkommet/"| I --> R
  B -.-> P -.-> I
```

**Building forms.** The nation describes each form in Excel, one row per line on
the form ("a text field for the name", "a heading", "tick boxes for every
scholarship"). Pressing *Bygg blanketter* creates every form in both languages.
Every field gets a fixed name; that name later becomes a column in the review
workbook.

**Reading applications.** Each applicant's files are put in a folder of their own
under `inkommet/`. Pressing *Import applications* (*Läs in ansökningar* in
Swedish) produces `ansokningar.xlsx` with:

- **Översikt** (*Overview*): one row per applicant, all warnings in plain
  language, and columns where the committee records its decision
- **Bilagor** (*Attachments*): one row per file: what it is, who signed it
- **one sheet per form type**: one row per application, one column per question

Running it again later adds new applicants and keeps everything the committee
has typed. The workbook is written in the app's language when it is created
(Swedish by default) and keeps that language on every later import, because the
committee's columns are found by their header text.

**What is checked automatically:**

- digital signatures: present, intact, by the right people (applicant and the
  required number of witnesses), nobody signing twice
- Swedish personal identity number: 12 digits, real date, correct check digit
- required attachments (for example a Ladok transcript) present
- text that did not fit its box (the full text is still put in the cell)
- forms that are still unsigned, old paper forms, unreadable files

## 4. Words used in this document

| Word | Meaning |
|---|---|
| **PDF form / fillable field** | A box in a PDF that can be typed into or ticked. The technical name is *AcroForm field*. |
| **Flattened** | When eduSign signs a PDF it turns every fillable field into ordinary printed text and drawings. The answers are still visible but no longer stored as field values, so the program reads them from *where* they appear on the page: the text inside each box, and how dark each tick box is. |
| **eduSign** | The Swedish universities' e-signature service that applicants and witnesses use. |
| **Version code** | Six characters such as `848631`, printed in every form's footer (`GH-blankett ansokan-sv-848631`). It is a fingerprint of where every field sits. If a field moves, the code changes. |
| **Template index** | `mallar/index.json`: for every version ever built, where each field is. The importer's memory. |
| **Scan marks** | The four square corner markers (*ArUco markers*) and the QR code printed on each page for reading paper copies. |
| **Kernel** | The program's own logic, written without any third-party library. |
| **Port** | A written promise (an *interface*) of what a component can do, such as "turn a layout into a PDF". The kernel only ever uses ports. |
| **Adapter** | A small piece of code that keeps a port's promise using one specific library, such as "turn a layout into a PDF *using pdf-lib*". |
| **Use case** | One thing a user can ask for: *create project*, *build forms*, *import applications*. |
| **Composition root** | The file that decides which adapter fills which port. There are two: one for the app, one for the command line and tests. |
| **Contract test** | A set of checks every adapter for a port must pass, so a new library can be verified as a drop-in replacement. |

## 5. How the code is organised

### The idea: ports and adapters

Programs that depend directly on many libraries tend to "rot". When one library
breaks, is abandoned or changes its licence, the fix spreads everywhere. This
program avoids that with a pattern called **ports and adapters** (also known as
*hexagonal architecture*):

```mermaid
flowchart TB
  UI["App window<br/>src/ui"] --> UC
  CLI["Command line<br/>scripts/cli.ts"] --> UC
  subgraph Kernel["Kernel — our own code, no libraries (src/kernel)"]
    UC["Use cases<br/>create project · build forms · import applications"]
    L["Rules<br/>layout · validation · checks · reading answers"]
    P["Ports (interfaces)<br/>PdfFormRenderer · SignatureInspector · …"]
    UC --> L --> P
  end
  P -. "kept by" .-> A
  subgraph Adapters["Adapters — one library each (src/adapters)"]
    A["pdf-lib · pdf.js · PKI.js · ExcelJS · read-excel-file<br/>OpenCV · zxing · Tauri fs · …"]
  end
  C["Composition roots<br/>src/composition"] -- "chooses" --> A
```

- The **kernel** holds all the knowledge: how a form is laid out, how answers are
  read, what counts as a valid signature, what goes into which Excel column. It
  does not import a single library.
- Wherever the kernel needs a library's help, it uses a **port**: an interface
  in `src/kernel/ports`, one per file, each explaining what it promises and why
  it exists.
- Each **adapter** in `src/adapters/<library>` keeps one port's promise with one
  library.
- The **composition roots** (`src/composition/tauri.ts` for the app,
  `src/composition/node.ts` for the command line and tests, and
  `src/composition/selfcheck.ts` for the applicant self-check page) are the *only*
  places that name concrete adapters.

**What this buys:** replacing a library means writing one adapter, running that
port's contract test, and changing one line in each composition root that uses it. Nothing in
the kernel changes. This has already happened twice during development (see
[section 10](#10-decisions-and-the-reasons-behind-them)).

**Enforced, not just intended:** `test/architecture.test.ts` fails if the kernel
imports a library, if an adapter imports another adapter, or if anything other
than a composition root picks an adapter. It also checks that there are exactly
three composition roots, and that the self-check page leaves out OpenCV, zxing
and ExcelJS.

### Folder map

```
stipendieverktyg/                   the repository
├─ app/                             the desktop app (this document describes it)
│  ├─ src/
│  │  ├─ kernel/                    our own logic — no libraries
│  │  │  ├─ ports/                  one interface per file + index.ts (bundles per use case)
│  │  │  ├─ model/                  shared types and rules (form definitions, layout, template index, scan marks, errors)
│  │  │  ├─ project/                folder/file names; the "create project" use case
│  │  │  ├─ build/                  the "build forms" use case and its rules
│  │  │  ├─ import/                 the "import applications" use case and its rules
│  │  │  ├─ selfcheck/              the applicant self-check (ADR 0011): is one applicant's set of files complete?
│  │  │  ├─ i18n/                   messages (key + values) and translate(); no texts of its own (ADR 0004)
│  │  │  └─ util/                   small path and picture helpers
│  │  ├─ adapters/<library>/        one folder per library (+ shared/ for helpers several adapters share)
│  │  ├─ composition/               tauri.ts (app), node.ts (command line, tests), selfcheck.ts (self-check page)
│  │  ├─ selfcheck/                 the applicant self-check page's code (the page is app/selfcheck.html)
│  │  ├─ locales/                   en.json (source language) and sv.json: every text the user sees
│  │  └─ ui/                        the app window's code (index.html is in app/)
│  ├─ src-tauri/                    the native shell (Rust): opens the window; file, folder-dialog and folder-memory plugins
│  ├─ resources/                    the starter blankettdefinitioner.xlsx shipped with the app
│  ├─ scripts/                      command line, UI smoke test, icon and marker-table generators
│  └─ test/                         unit, contract, architecture and end-to-end tests (+ fixtures)
├─ blankettdefinitioner.xlsx        the nation's form definitions
├─ blanketter/, mallar/, exempel/   published forms, template archive and samples
├─ .github/workflows/               CI (tests on every pull request) and Release (installers for every OS)
├─ docs/ARCHITECTURE.md             this document
├─ README.md                        overview and a Swedish quick start for the nation
└─ CLAUDE.md                        working rules for AI coding assistants
```

Every source file starts with a banner that says what *kind* of file it is (port,
adapter, kernel logic, use case, model, composition root, UI, test, script), why
it exists, and what is inside. Every exported function, class and field has a
documentation comment that editors such as VS Code show when you hover over its
name. `test/documentation.test.ts` fails if either is missing, so the
documentation cannot quietly fall behind the code.

## 6. How each job works, step by step

### Building forms (`kernel/build/buildForms.ts`)

1. **Read the definitions** (`SpreadsheetReader` port) and convert the sheets
   into the typed form definition model (`convertWorkbook.ts`,
   `model/formDefinition.ts`, ADR 0015). Cells that cannot be converted (an
   unknown type, a number that is not a number) are listed together.
2. **Check every row** (`validate.ts`). All mistakes are listed together with
   sheet and row number, such as *"ansokan rad 14: okänd typ 'fätl'"*, and
   nothing is written until the workbook is correct. Every name in a `kräver`
   column must be a kind on the *Dokumenttyper* sheet (or, without that sheet,
   a kind in `DOC_TYPES`) or a form id, so a typo cannot silently drop a
   requirement (ADR 0012, rule 4).
   Each problem is a `DefinitionProblem` that also says which form and row
   (or scholarship) and which property it belongs to, so the form designer can
   show it on that row; the build lists their messages.
3. **Lay out** each form in each language (`layoutEngine.ts`). This is our own code:
   it decides where every label, field and line goes, wraps long texts, starts new
   pages, and draws the footer and the scan marks. The result is plain data
   (`model/layout.ts`), not a PDF. Each form is laid out twice: the first pass
   finds the page count and the version code, the second prints them.
   Every text also says what it is (title, section heading, label, help text,
   running text or footer decoration), where its e-mail and web addresses are,
   and whether it goes on from the line before; the layout carries the form's
   language. The renderer turns these into a tagged PDF instead of guessing from
   font size (#96, ADR 0013).
4. **Version code** (`versionHash.ts`): the SHA-1 fingerprint of the field list
   (names, pages and positions rounded to 2 decimals) written as plain JSON, so a
   form that is rebuilt unchanged keeps its code.
5. **Draw** the PDF (`PdfFormRenderer` port, PDFKit) as a tagged PDF/UA-1 file with
   the embedded Noto Sans font, and save it in `blanketter/` (to publish) and in
   `mallar/` (the archive).
6. **Record** the version in `mallar/index.json`. Old versions are never removed, so
   forms already handed out stay readable.

### Previewing one form (`kernel/build/previewForm.ts`)

The form designer (ADR 0015) shows a live preview. `previewForm` checks one
form, lays it out (`layOutForm`, the same two passes as a build), draws the PDF
with the same `PdfFormRenderer`, and draws its pages as grey pictures with the
`PdfPageRasterizer` the importer uses. Nothing is written. A form with problems
gets its problems back and no pages. Measured on a slow 4-core test machine
for the largest form: layout 17 ms, PDF 280 ms (mostly embedding the font),
pictures 130 ms for three pages. In headless Chrome (the UI smoke test) a
two-page form takes 350–450 ms. The *Forms* tab (`src/ui/designer/formsView.ts`)
lists the forms and shows these pictures.

### Editing rows (`src/ui/designer/rowEditor.ts`)

The *Forms* tab lists the chosen form's rows with their kind, field name,
Swedish text, problem count and a mark when an English text is missing. The
panel for the chosen row shows only the properties its kind uses,
`ROW_PROPERTIES` in `kernel/model/formDefinition.ts`; changing the kind drops
the others. `test/kernel/rowProperties.test.ts` checks that the list names
everything the layout reads. Every change goes into the definitions in
memory; the view checks the form again at once and redraws the preview 400 ms
after typing pauses. *Save* (Ctrl+S) writes all definitions to `blanketter.json`
(`saveDefinitions`), also with problems so no work is lost; with unsaved
changes, *Read again* and closing the window ask first.

Buttons above the list add a row of a chosen kind after the chosen row, and
duplicate, move or remove the chosen row; rows can also be dragged by their
handle or moved with Alt+Up and Alt+Down. The rules (where a new row goes,
which properties it starts with, the free field name a copy gets) are kernel
logic in `kernel/design/rowEdits.ts`. While a row's field name is still the one
suggested from its label, a new Swedish label suggests a new name
(`suggestKey`: "Födelsedatum" gives `fodelsedatum`, a taken name gets `_2`).
*Undo* and *Redo* (Ctrl+Z, Ctrl+Y outside text boxes) use
`kernel/design/history.ts`, which keeps copies of all the definitions: the
editor records the state before each change, once per typing burst in one box.

A form's own settings (built or not, titles, file names, witnesses,
certifiers, what must be sent with it, label width) are in a *Form settings*
panel above the rows (`src/ui/designer/formSettings.ts`); its id is shown but
not editable, because requirements and built forms name it. Below the forms,
*Shared texts*, *Scholarships* and *Document kinds* open the list editor
(`src/ui/designer/listEditor.ts`), one card per item. Both describe their
boxes with `Field` (`src/ui/designer/fields.ts`), so every panel has the same
labels, "empty means default" rule, problem marking and undo recording. The
keys of the three lists are checked like row keys: well formed and used once
(`validateScholarships`, `validateListKeys`).

### Importing applications (`kernel/import/importTerm.ts`)

```mermaid
flowchart LR
  F["each file"] --> K{"what is it?"}
  K -->|"our form,<br/>still fillable"| LV["read field values"]
  K -->|"our form,<br/>flattened"| FL["text inside each box<br/>+ darkness of each tick box"]
  K -->|"picture / scan<br/>with markers"| SC["straighten → QR code<br/>→ darkness of each tick box"]
  K -->|"attachment"| AT["kind by keywords"]
  LV & FL --> CH["checks: signatures,<br/>personal number, …"]
  SC --> CHP["checks: missing pages,<br/>fields to read by hand"]
  CH & CHP & AT --> AP["summary per applicant"] --> WB["ansokningar.xlsx"]
```

1. **Inspect each file** (`inspectFile.ts`):
   - **What is it?** (`classify.ts`) Our own forms are recognised by the code in
     their footer. Attachments are recognised by keywords (for example "Ladok",
     "Resultatintyg"), taken from the document kinds stored with the most
     recently built form version (the *Dokumenttyper* sheet, ADR 0012); an index
     built before that sheet existed falls back to `DOC_TYPES` in the code. Kinds
     that need not be a PDF are never recognised. Old paper versions of our own
     forms are recognised by keywords in the code. Anything else is listed for a
     person to look at.
   - **Signatures** (`SignatureInspector` port, PKI.js; judged by `signatures.ts`).
   - **Answers** (`readFields.ts`), in one of three ways:
     - *still fillable*: read the stored values
     - *flattened by eduSign*: collect the text inside each field's box (positions
       from the template index, text from the `PdfTextInspector` port, pdf.js). For
       tick boxes, draw the page as a picture and measure how dark the middle of
       each box is (`PdfPageRasterizer` port).
     - *paper copy*: see below
   - **Checks** (`checks.ts`): personal number; who has signed.
2. **Summarise each applicant** (`applicant.ts`): forms found, required attachments
   missing, files to review, all warnings. The required kinds are the union of
   each form's `kräver` and the `kräver` of every scholarship ticked on it, from
   the form version's entry (ADR 0012, rule 3); a kind missing only for a
   scholarship gets a warning naming the scholarship. A kind whose `pdf` box is
   unticked is never checked: the reviewer gets a note to check it by hand. The
   reminder of every ticked scholarship is listed with the warnings, in the
   language of the applicant's form.
3. **Write the workbook** (`reviewBook.ts`, `ReviewWorkbookStore` port, ExcelJS),
   adding only rows that are not there yet and never touching the committee's
   own columns. Sheet names, headers and warnings are translated here, into the
   workbook's language (`workbookLanguage()` recognises it by the overview
   sheet's name). Until this step, warnings are messages (a key and values).

### Checking one application (`kernel/selfcheck/checkApplication.ts`)

The applicant self-check page ([ADR 0011](explanation/decisions/0011-applicant-self-check-page.md))
runs steps 1 and 2 of the import on the files one applicant is about to send,
with the same code, but without the paper-copy reader. Each warning becomes an
item that is a *problem* or *could not confirm* (`warningResults.ts`); a form
without warnings and each required attachment found, for the form and for every
ticked scholarship (`requiredDocuments` in `applicant.ts`), are *confirmed*. A
kind whose `pdf` box is unticked is never confirmed: the applicant gets a hint to
check it by hand. A ticked scholarship's reminder is always shown, as *could not
confirm*, so it keeps the application from being complete (ADR 0012). The
application is "complete, as far as this page can check" only when there is at
least one digital form, no paper form and no warning at all. The ports it needs
are `InspectPorts`, the part of `ImportPorts` that reads files.

### Paper copies (`kernel/import/scans.ts`)

For each picture (a photo, or a page of a scanned PDF):

1. **Find the corner markers** (`ScanRectifier` port, OpenCV). Each marker's number
   says which page and which corner it is, so photos taken upside down are
   handled automatically.
2. **Straighten** the picture onto the page. OpenCV estimates how the photo is
   tilted and stretched, ignoring a wrongly detected marker if there is one, and
   redraws it straight. At least two of the four markers must be found, so a
   thumb over one corner is fine.
3. **Read the QR code** (`QrCodeReader` port, zxing). It holds the version code
   and page number (`GH:848631:1`), which identify the template. The code is read
   from a sharp, enlarged cut-out at its known position.
4. **Read the ticks** with the same darkness measure as for flattened forms.
   Handwritten text fields are listed for manual reading, not guessed.

Pages from several files (one photo per page) are merged per form.

### Where the scan marks are, and why they are safe

- All marks are **8 mm from the paper edge**. Printers cannot print the outermost
  3–6.35 mm of a sheet, so the marks are never cut off or moved by the printer.
- **Corner markers**: 8 × 8 mm squares in the four corners, outside the content
  area (which starts 17.6 mm from the edges).
- **QR code**: 8 × 8 mm, centred in the empty top margin.
- Each mark keeps a **white margin** clear of any text or field, because the
  detectors need it. `test/kernel/scanMarks.test.ts` checks both rules on every
  page of every real form.
- The marks do not change any field position, so **version codes stay the same**
  with or without them. They can be switched off in the app.

## 7. Files and formats

### Project folder

| Path | What it is | Who writes it |
|---|---|---|
| `blankettdefinitioner.xlsx` | The nation's description of every form | the nation, in Excel |
| `blanketter/*.pdf` | Finished forms to publish | the app |
| `mallar/index.json` | Template index: where every field of every version is | the app (never edit or delete) |
| `mallar/<id>-<lang>-<code>.pdf` | Archive copy of every version ever built | the app |

### Term folder

| Path | What it is |
|---|---|
| `inkommet/<applicant>/…` | One folder per applicant with all their files (subfolders allowed) |
| `ansokningar.xlsx` | The review workbook written by the app |

### `blankettdefinitioner.xlsx`

| Sheet | One row per | Important columns |
|---|---|---|
| **Blanketter** | form | `id` (also the name of its sheet), `med` (include? ja/nej), `titel_svenska`, `titel_english`, `filnamn_svenska`, `filnamn_english`, `vittnen` (witnesses), `intygare` (certifiers), `kräver` (required attachments, `;`-separated), `etikettbredd` (label width) |
| **Gemensamt** | shared text | `nyckel`, `svenska`, `english`. Use anywhere as `{nyckel}`. |
| **Stipendier** | scholarship | `nyckel`, `svenska`, `english`, and optionally `kräver` (document kinds required when the scholarship is ticked, `;`-separated), `påminnelse_svenska` and `påminnelse_english` (a reminder for the applicant) |
| **Dokumenttyper** (optional) | kind of document an applicant attaches | `nyckel` (used in `kräver`), `svenska`, `english`, `nyckelord` (keywords, `;`-separated; any of them in a PDF's text identifies the kind), `pdf` (checkbox; empty counts as ticked; unticked means any file format, never checked by the app) |
| *one per form* | line on the form | `typ`, `nyckel` (field name: a–z, 0–9, _), `svenska`, `english`, `val_svenska`/`val_english` (choices, `;`-separated), `delnycklar` (sub-field names), `bredd`, `rader`, `kolumner`, `max_tecken`, `samma_rad` (same line as previous), `hjälp_svenska`/`hjälp_english` (help text) |

Row types are listed in `ROW_TYPE_NAMES` in `app/src/kernel/build/convertWorkbook.ts`. The workbook's own
**Läs mig** sheet explains them for the people who edit it.

### `blanketter.json` (being introduced, ADR 0015)

The form designer keeps the same definitions in one JSON file in the project
folder, described by `app/src/kernel/model/formDefinition.ts` and read and
written by `app/src/kernel/build/definitionsFile.ts`. It starts with
`schemaVersion` (1), then `forms` (each with its `rows`), `sharedTexts`,
`scholarships` and `documentKinds`. Row types are English identifiers
(`text`, `digits`, `choice`, `heading`, ...) and choices are lists of
`{ key, sv, en }`. Reading rejects unknown properties and wrong values with the
place in the file, such as `forms/ansokan/rows/6/type`; writing always gives
the same text for the same definitions. `app/src/kernel/build/convertWorkbook.ts`
converts a workbook into this model, keeping every cell's meaning.

Which file is read (`readDefinitions` in `kernel/build/buildForms.ts`): with
the feature `formDesigner` on (the default; off with its toggle in the app or
`--no-feature formDesigner` on the command line), `blanketter.json` when the project has one, otherwise the
workbook. With it off, always the workbook. The designer always reads the file
when there is one, and its first save creates it. Building from a saved file
gives the same version codes as building from the workbook it came from
(`test/kernel/definitionsSource.test.ts`).

The nation's definitions (repository root), the template a new project starts
from (`app/resources/`) and the test project (`app/test/fixtures/`) each ship a
`blanketter.json` beside the workbook, made with `npm run cli -- convert
<folder>`. `test/kernel/shippedDefinitions.test.ts` checks that each holds
exactly what its workbook says. *Create project* writes both files when the
form designer is on, as it is by default.

### Template index (`mallar/index.json`)

Keyed by `<id>-<lang>-<code>` (for example `ansokan-sv-848631`). Each entry holds the
title, required witnesses and attachments, build time, every field's page and
rectangle (`[left, bottom, right, top]` in PDF points from the bottom-left), the
labels of choose-one groups, for versions with scan marks every marker's
corners, when the definitions have a *Dokumenttyper* sheet the document
kinds (`documentKinds`), and the requirements and reminders of the
scholarships on the form that have any (`scholarshipRules`).

The version code depends only on the layout, so changing a document kind, a
`kräver` or a reminder text does not create a new version. Building again
**updates the entry of the unchanged version in place**: a form already handed
out is then imported, and checked by the self-check page, with the newest
rules. This is on purpose: the committee fixes a keyword or a reminder for
every applicant at once, and a form still looks and reads the same. Types: `app/src/kernel/model/template.ts`.

### Codes printed on the forms

| Where | Content | Used for |
|---|---|---|
| Footer, bottom left | `GH-blankett ansokan-sv-848631` | recognising digital forms |
| QR code, top centre | `GH:848631:1` (version code, page) | recognising paper copies |
| Corner markers | ArUco 4×4 markers no. `4 × page + corner` | straightening paper copies |

## 8. Ports and adapters: the full list

| Port (`src/kernel/ports`) | What it promises | Adapter (`src/adapters`) | Library |
|---|---|---|---|
| `FileSystem` | read/write files and folders | `tauri/TauriFileSystem` (app), `node/NodeFileSystem` (Node), `browser/BrowserFileListFileSystem` (self-check page; read-only, over the dropped files) | Tauri fs plugin; Node; the browser's `File` |
| `SpreadsheetReader` | read every sheet of an .xlsx as text | `read-excel-file/ReadExcelFileSpreadsheetReader` | read-excel-file |
| `TextMetrics` | width of text in the form font | `pdfkit/PdfKitTextMetrics` | PDFKit (fontkit), Noto Sans |
| `PdfFormRenderer` | draw a layout as a fillable, tagged PDF/UA-1 file | `pdfkit/PdfKitFormRenderer` | PDFKit (fontkit), Noto Sans |
| `PdfFormFieldReader` | read answers of fillable fields | `pdf-lib/PdfLibFieldReader` | pdf-lib |
| `PdfTextInspector` | all text of a page, with positions | `pdfjs/PdfJs.ts` (`PdfJsTextInspector`) | pdf.js (+ pdf-lib, see §10) |
| `PdfPageRasterizer` | draw a page as a picture | `pdfjs/PdfJs.ts` (`PdfJsRasterizer`) | pdf.js + a canvas |
| `SignatureInspector` | facts about digital signatures | `pkijs/PkijsSignatureInspector` | PKI.js, asn1js |
| `ReviewWorkbookStore` | create/open/edit/save the review workbook | `exceljs/ExcelJsReviewWorkbookStore` | ExcelJS |
| `MarkerEncoder` | corner-marker and QR patterns to print | `aruco-qrcode/ArucoQrMarkerEncoder` | qrcode-generator; table from OpenCV |
| `ScanRectifier` | find markers, straighten pictures | `opencv/OpenCvScanRectifier` | OpenCV.js |
| `QrCodeReader` | decode QR codes | `zxing/ZxingQrReader` | zxing-wasm |
| `ImageDecoder` | open photo files | `browser/BrowserImageDecoder` (app), `node/NodeImageDecoder` (Node) | web view; @napi-rs/canvas |
| `Hasher` | SHA-1 fingerprints | `webcrypto/WebCryptoHasher` | Web Crypto (built in) |
| `Clock` | current time | `system/SystemClock` (`SystemClock`, `FixedClock` for tests) | — |
| `Reporter` | progress messages | small objects in `ui/main.ts`, `scripts/cli.ts` | — |

## 9. Third-party packages and the problems they solve

### Used by the app

| Package | Version | Licence | Problem it solves | If it ever has to go |
|---|---|---|---|---|
| **Tauri** (`tauri`, `@tauri-apps/api`, `plugin-fs`, `plugin-dialog`, `plugin-persisted-scope`) | 2.x | MIT/Apache-2.0 | A small desktop app (≈ 7 MB) for Windows, Mac and Linux built from a web page; file access and folder dialogs; remembering which folders the user granted | Electron (larger download). Only `src-tauri/`, `adapters/tauri/`, `composition/tauri.ts` and the folder dialog in `ui/main.ts` would change |
| **pdfkit** (with **fontkit**) | 0.21 | MIT | Drawing the forms as tagged PDF/UA-1 files with fillable fields and an embedded font (ADR 0013); measuring text in that font | The adapter writes field dictionaries and appearances itself, so a successor needs only structure tags and TrueType embedding. No drop-in alternative in JavaScript; the pdf-lib renderer it replaced could not tag |
| **pdf-lib** | 1.17.1 | MIT | Reading field values; the enlarged-page copy for pdf.js | The project is no longer actively developed but stable. Drop-in successors: `@cantoo/pdf-lib`, `@libpdf/core` |
| **@expo-google-fonts/noto-sans** (Noto Sans) | 0.4 | OFL-1.1 (font), MIT (package) | The font the forms embed (#94, ADR 0013): regular, bold and italic TrueType files that cover every Latin letter, Vietnamese included (ễ, ł, ș). Bundled with `?url`, loaded by the app's and Node's composition roots (`adapters/shared/formFonts.ts`) | Any OFL sans-serif TrueType font with the same coverage, such as DejaVu Sans (wider, a little larger) or Noto Sans straight from Google |
| **pdfjs-dist** (pdf.js) | 6.5 | Apache-2.0 | Reading text with positions; drawing pages as pictures | Mozilla maintains it actively; alternative: PDFium compiled to WebAssembly |
| **pkijs**, **asn1js** | 4.x | BSD-3-Clause | Checking PDF digital signatures (CMS/PKCS #7) | Maintained by PeculiarVentures; alternative: a Rust signature crate via Tauri |
| **exceljs** | 4.4.0 | MIT | Writing the review workbook with colours, frozen headings and drop-down lists | Maintenance is slow but the library is stable. Alternative: SheetJS Pro, xlsx-populate |
| **read-excel-file** | 9.3 | MIT | Reading the definitions workbook | SheetJS (from its own website), ExcelJS (once its comment bug is fixed) |
| **@techstark/opencv-js** (OpenCV) | 5.0.0-release.1 (pinned exactly) | Apache-2.0 | Finding corner markers, correcting perspective in photos | `@ar-js-org/aruco-rs` (markers) plus any homography routine |
| **zxing-wasm** | 3.1 | MIT | Reading QR codes in photos | `jsQR`; OpenCV's own QR reader (weaker) |
| **qrcode-generator** | 2.0 | MIT | Making the QR codes to print | `qrcode` |

### Used only for development and tests

| Package | Purpose |
|---|---|
| `typescript` | Type checking (the code is TypeScript; version 7) |
| `typescript5` (alias of `typescript@5`) | Only for `test/documentation.test.ts` and `test/listLayout.test.ts`: TypeScript 7 has no programming interface yet |
| `vite` | Bundles the app's web page; copies pdf.js's worker, zxing's WebAssembly and the form fonts into the app so it works offline |
| `vitest` | Runs the tests |
| `tsx` | Runs TypeScript scripts (command line, UI smoke test) |
| `@napi-rs/canvas` | Drawing and picture decoding in Node (tests and command line only) |
| `playwright-core` | Drives Chrome in the UI smoke test |
| `@tauri-apps/cli` | Builds the desktop app |

## 10. Decisions, and the reasons behind them

- **TypeScript + Tauri.** Runs on Windows, Mac and Linux from one code base. The
  installer is small, and GitHub Actions can build all three for a GitHub Release.
  All PDF work happens in JavaScript libraries, so no Python or other runtime has
  to be installed.
- **No compatibility with the Python prototype** (ADR 0006). The app was ported
  from it, but nothing has to match its output any more, and the parity tests
  were removed. The version code no longer copies Python's number formatting
  (#64), so every form got a new code once; forms built before that still import
  through their entries in `mallar/index.json`. The layout engine uses its own
  whole-word names (#69), and comments give their own reasons instead of citing
  the prototype (#70); the rollout is tracked in #68.
- **UTF-8 text files with LF line endings** (ADR 0007). Å, ä and ö may be written
  as themselves; `.editorconfig` and `.gitattributes` set the encoding and line
  endings, and `test/encoding.test.ts` fails on a file saved in another encoding.
- **The layout says what each text is** (ADR 0013, #96). The layout engine gives
  every text a role (heading, paragraph, label, help text, decoration) and marks
  its links, so the renderer only has to draw.
- **Forms are tagged PDF/UA-1 files** (ADR 0013, #98). PDFKit writes the
  structure tree (headings, paragraphs, links, one `Form` element per field),
  the language and tab order by structure, so screen readers can fill in the
  forms. The forms embed Noto Sans, and the whole regular font is embedded for
  typed text, so a reader can show any Latin letter an applicant types (about
  200 KB more per PDF). The switch gave every form a new version code once.
- **The self-check page is a folder of static files, not one HTML file** (#90).
  Inlining everything into one file would need a new Vite plugin (ADR 0005) and
  makes the page about a third larger (the pdf.js worker as base64), and it still
  could not start the worker from `file://`. Measured: 2.67 MB as four files.
- **A third composition root for the self-check page** (ADR 0011, #89). The page
  is a plain web page, so `composition/selfcheck.ts` wires only the ports that
  read one file (`InspectPorts`): a read-only file system over the dropped files,
  pdf-lib, pdf.js and PKI.js (which uses the browser's Web Crypto). OpenCV and
  zxing (paper forms) and ExcelJS (the workbook) are left out to keep the page small.
- **Unfinished features hide behind toggles** (CONTRIBUTING.md, section 4).
  `src/ui/features.ts` keeps the list; each toggle can be ticked under
  *Experimental features* in the window, is remembered between runs, and
  starts as its default (`FEATURE_DEFAULTS`). The first is
  `formDesigner` (ADR 0015, #135), on by default since the designer is
  complete: tabs appear for the form designer, and the build reads
  `blanketter.json`. Turning it off brings back the workbook-only app until the
  toggle is removed (#149).
- **The kernel decides, adapters only report.** For example, the signature
  adapter reports facts (intact? covers the whole file?) and the kernel decides
  what is "OK". A new library therefore cannot silently change the rules.
- **Library swaps that already happened:**
  - *Reading the definitions:* ExcelJS could not open the workbook (it fails on
    comment files stored with absolute paths, which openpyxl writes). The
    adapter was switched to `read-excel-file`; nothing else changed. ExcelJS still
    writes the review workbook, which it handles well.
  - *Reading QR codes:* OpenCV's QR reader missed small codes in photos. QR
    reading became its own port, backed by zxing; OpenCV keeps markers and
    straightening.
- **Workarounds inside adapters (so the kernel never sees them):**
  - pdf.js ignores text outside the page. On flattened forms, text that
    overflows a box can run past the paper edge, so the pdf.js adapter reads text
    from a copy with enlarged page boxes (made with pdf-lib). Positions are unaffected.
  - PDFKit's form helpers write no appearance streams and cannot set a maximum
    length, so the PDFKit adapter writes the field dictionaries and draws each
    field's look itself. It also turns off PDFKit's default Helvetica (missing
    in the browser build) and stops PDFKit from writing a PDF/A-1 `CIDSet`,
    which PDF/UA validators reject.
  - zxing-wasm downloads its WebAssembly from the internet by default; the app
    always passes the bundled copy, so it works offline.
  - OpenCV's module looks like a promise to JavaScript, so it is loaded through a
    small wrapper file.
- **Paper copies are a backup, not a second channel.** Ticks are read
  automatically; handwriting is not (it is too unreliable). Those fields are
  listed for manual entry.
- **Scan marks never move fields**, so turning them on did not change any version code.
- **Folders outside the home folder** (other drives, network shares) work: a
  folder picked in the dialog is granted to the app and remembered between runs
  (Tauri `persisted-scope` plugin).

## 11. Testing

Run from `app/`:

| Command | What it checks |
|---|---|
| `npm test` | Everything below except the UI smoke test (about 15 seconds) |
| `npm run typecheck` | The TypeScript types |
| `npm run build && npm run test:ui` | The built app window in Chrome, end to end (needs Google Chrome) |

| Test | Purpose |
|---|---|
| `test/kernel/kernel.test.ts` | The kernel's rules, with in-memory fake ports (proves no library is needed) |
| `test/kernel/scanMarks.test.ts` | Scan marks are printer-safe and never overlap content, on every real page |
| `test/contracts/contracts.ts` + `test/adapters/contracts.test.ts` | Every adapter keeps its port's promise. **A replacement library must pass the same contract.** |
| `test/adapters/taggedForm.test.ts` | A built form has the PDF/UA essentials: language, tab order by structure, every field in a `Form` element with a tooltip, the footer address as a tagged link |
| `test/adapters/generatedApplications.e2e.test.ts` | The self-check over generated applications ([ADR 0014](explanation/decisions/0014-prove-self-check-on-generated-applications.md)): a complete one in each language is complete, and each defective one shows exactly its expected warnings. The applications are made while the test runs (`test/support/`): forms built from the test definitions, filled in for invented people, signed with test certificates |
| `test/adapters/scan.e2e.test.ts` | Print → tick with a pen → photograph badly (tilted, upside down, thumb over a corner) → import |
| `test/architecture.test.ts` | The dependency rules of [section 5](#5-how-the-code-is-organised) |
| `test/documentation.test.ts` | Every source file has a banner; every export has hover documentation |
| `test/listLayout.test.ts` | Every list written over several lines ends with a comma, and data lists with more than three items have one item per line, so adding an item changes one line ([ADR 0009](explanation/decisions/0009-list-layout.md)); Rust is checked by `cargo fmt --check` in CI |
| `scripts/ui-smoke.ts` | The real app window: create project, build, import samples plus a photographed paper form |
| `scripts/selfcheck-smoke.ts` | The built self-check page: size budget, every sample checked and none called complete, no request outside the page's own files, English switch (ADR 0011, rules 2, 4 and 10) |
| veraPDF in CI (`.github/workflows/ci.yml`) | Every form built from the test definitions passes the PDF/UA-1 check ([ADR 0013](explanation/decisions/0013-tagged-forms-with-pdfkit.md)). To run it locally, download `greenfield-apps-<version>.jar` from Maven Central and run `java -cp greenfield-apps.jar org.verapdf.apps.GreenfieldCliWrapper --flavour ua1 <pdf files>` |

The sample applications in `test/fixtures/exempel` cover: signed and flattened
forms, a witness who has not signed, a misspelled witness name, overflowing
text, an invalid personal number, an unsigned form, and attachments. They were
filled in on older versions of the forms, so `test/fixtures/mallar/index.json`
holds those versions' entries; the tests copy it into the project before
building, which also checks that a rebuild keeps older versions readable.

`npx tsx scripts/make-test-applications.ts <folder>` writes the generated
applications to a folder, with `print-pack.pdf` and a shot list (`SHOTS.md`)
for photographing printed forms. Nothing in them is real: the people are
invented and the signatures come from test certificates, so real signatures
(which carry personal details) never need to enter the repository.

## 12. Building and releasing

**Develop:** in `app/`, `npm install`, then `npm run app:dev` opens the app with live reload
(needs Rust; on Linux also the WebKitGTK packages listed in `.github/workflows/release.yml`).

**Self-check page:** `npm run build:selfcheck` writes the applicant self-check
page (ADR 0011) to `app/dist-selfcheck/`: `selfcheck.html`, one script, the pdf.js
worker and a style sheet, about 2.7 MB, with the repository's `mallar/index.json`
embedded (`SELFCHECK_INDEX=<path>` embeds another). Asset paths are relative, so
the folder works from any folder of a web server. It does not work when opened as
a file (`file://`): browsers block module scripts and workers there. `npm run build`
builds it too, and `npm run test:ui` checks it.

**Release:** push a version tag (`git tag v0.2.0 && git push origin v0.2.0`). The
*Release* workflow builds installers for Windows (`.msi`, `.exe`), Mac (`.dmg`,
Apple Silicon and Intel) and Linux (`.AppImage`, `.deb`), and attaches them to a
**draft** GitHub Release. Check it and press *Publish*. Remember to raise the
version in `app/package.json`, `app/src-tauri/tauri.conf.json` and
`app/src-tauri/Cargo.toml` first.

**Code signing (not set up).** Unsigned apps trigger warnings: on Windows,
*"Windows protected your PC"* → *More info* → *Run anyway* (Swedish Windows: *Mer info* → *Kör ändå*); on Mac, open
*System Settings → Privacy & Security* and press *Open Anyway* (needed once). To
remove the warnings:

- **Mac:** an Apple Developer account (99 USD/year). Add the certificate and
  notarisation secrets described in Tauri's *macOS code signing* guide to the
  repository, and they are picked up by `tauri-action`.
- **Windows:** a code-signing certificate, or Azure Trusted Signing; see Tauri's
  *Windows code signing* guide.

**CI:** the *CI* workflow runs the Rust format check, the type check, all tests
and the UI smoke test on every pull request and every push to the default
branch, in one job. Changes that touch only documentation (`docs/`,
`proposals/`, Markdown files) skip it, and a newer push to a pull request
cancels the older run, to save Actions minutes (issue #78).

## 13. Maintenance guide

### Updating dependencies

1. `cd app && npm outdated` lists newer versions.
2. Update one library at a time (`npm install <name>@latest`).
3. Run `npm test`. A failing **contract test** points at the adapter that needs
   adjusting.
4. Run `npm run build && npm run test:ui`.
5. For Tauri, update the npm packages and `src-tauri/Cargo.toml` together (same major version).

### Replacing a library (example: pdf-lib)

1. Write a new adapter, e.g. `src/adapters/libpdf/LibPdfFormRenderer.ts`,
   implementing the same port (`PdfFormRenderer`).
2. Add one line to `test/adapters/contracts.test.ts`:
   `pdfFormRendererContract("libpdf", () => new LibPdfFormRenderer(), …)`.
3. When it passes, change the one line in `src/composition/tauri.ts` and
   `src/composition/node.ts`.
4. Run all tests, then delete the old adapter folder and uninstall the old package.

### Common changes

| I want to… | Where |
|---|---|
| change texts, add a question, add a form | `blankettdefinitioner.xlsx` only, then *Bygg blanketter* |
| add a new kind of row | `ROW_TYPES` in `kernel/model/formDefinition.ts`, its workbook name in `ROW_TYPE_NAMES` (`kernel/build/convertWorkbook.ts`), its checks in `kernel/build/validate.ts` and its layout in `kernel/build/layoutEngine.ts`. This changes no existing version code unless existing rows move; `test/kernel/layoutPin.test.ts` shows whether any did. |
| recognise a new kind of attachment | a row on the *Dokumenttyper* sheet of `blankettdefinitioner.xlsx`, then *Bygg blanketter* (`DOC_TYPES` in `kernel/import/classify.ts` is only the fallback for older indexes) |
| add a check on answers | `kernel/import/inspectFile.ts` (`typedValueWarnings`, `tickWarnings`) or `kernel/import/checks.ts`; give its warning a row in `kernel/selfcheck/warningResults.ts` (*problem* only if it is certain) and an applicant text `selfcheck-page-warning-*` |
| change the review workbook's columns or colours | `kernel/import/reviewBook.ts`; colours in the ExcelJS adapter |
| change the scan marks | `kernel/model/scanMarks.ts`; run `test/kernel/scanMarks.test.ts` and the paper end-to-end test |
| change the font of the forms | `FORM_FONT_FILES` in `adapters/shared/formFonts.ts` and the three font `?url` imports in `composition/tauri.ts`. Keep one open-licence font that covers Vietnamese. Once the forms are drawn with it (#98), a new font changes every version code. |
| change the app window | `app/index.html`, `src/ui/main.ts`, `src/ui/style.css` |
| add a feature toggle | `FEATURES` in `src/ui/features.ts`, a checkbox `feature-<name>` under *Experimental features* in `index.html` and its text; read it with `isFeatureOn("<name>")` |
| change or add a text the user sees | `src/locales/en.json` first, then the same key in `sv.json`; use the key in the code (`msg("...")` or `data-i18n` in `index.html`). Keep the keys in sorted order. `test/locales.test.ts` checks both files. |

### When something goes wrong

| Symptom | Likely cause |
|---|---|
| "…är öppen i Excel" | Close the workbook in Excel and run again. |
| "okänd blankettversion" | The PDF was built in another project folder, or `mallar/` was deleted. Copy the old `mallar/index.json` entries back. |
| Every field empty for a signed form | eduSign changed how it flattens forms. Compare a new sample with `test/fixtures/exempel`; the logic is in `kernel/import/readFields.ts`. |
| Signature shown as "ÄNDRAD EFTER SIGNERING" | Something was added to the PDF after signing without a later signature. Check the file manually. |
| Signature shown as "KONTROLLERA I EDUSIGN" | Nothing that was signed has changed, but Web Crypto could not verify the signature itself. eduSign's signatures always end up here, because eduSign writes a valid format that Web Crypto rejects (#93). Check the file in eduSign's validation service. |
| Photo not recognised | Too blurry, or fewer than two corner markers visible. The note in *Bilagor* says which step failed. Ask for a straight scan. |
| App cannot open a folder after a move | Pick the folder again (access is granted per folder). |

## 14. Known limitations

- **Signatures:** eduSign's signatures cannot be verified by the app (Web
  Crypto rejects their format, #93). The app checks only that the signed content
  is unchanged, and the committee verifies the signature in eduSign's
  validation service. Changes added after a signature are accepted when a later
  signature with unchanged content covers them, without checking *what* was changed (for
  example, that only form filling and signing happened). Certificates are not
  checked against a trust list; signer names are compared with the form
  instead. The logic is isolated in one adapter and one rule file, so it can be
  strengthened later.
- **Handwriting** on paper copies is not read; those fields are listed for manual
  entry, and signatures on paper must be checked by a person.
- **Fonts:** forms embed Noto Sans, which covers Latin, Greek and Cyrillic
  letters. Letters of other scripts (such as Chinese or Arabic) cannot be
  printed on the form or shown in typed text.
- **Signed forms are not accessible any more:** eduSign adds untagged content
  when it signs, so the signed copy is no longer PDF/UA. The tags matter while
  the applicant fills in the form.
- **iPhone photos in HEIC format** cannot be opened; ask for JPEG or a PDF scan.
- **The self-check page needs a web server.** Opened straight from disk
  (`file://`), browsers refuse its scripts. Any static host works, for example the
  nation's website or GitHub Pages; no file is sent to it.
- **Builds are not code-signed** (see [section 12](#12-building-and-releasing)).
