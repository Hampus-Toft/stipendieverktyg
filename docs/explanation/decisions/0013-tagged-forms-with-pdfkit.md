# ADR 0013: Build the forms as tagged PDF/UA files with PDFKit

- **Status:** Accepted
- **Date:** 2026-12-15
- **Decided by:** Hampus Toft
- **Difficulty:** ●●●○○ 3/5 (the parts on structure trees and appearance streams are 4/5)
- **Issue:** #95
- **Proposal:** F09, accessible forms (HTML report, not committed)
- **Supersedes:** none

> **In plain words:** A printed form only shows boxes and words on paper. A tagged PDF is like the same form with a guide whispering in your ear: "this is a heading", "this box asks for your name", "next comes your e-mail". A blind applicant's screen reader can only read what the guide says. Our old drawing tool could not write the guide, so we change tools.

## Context

When this ADR was written (2026-12-15), the `PdfFormRenderer` port was implemented with pdf-lib (`adapters/pdf-lib/PdfLibFormRenderer.ts`). pdf-lib drew the forms with the PDF standard font Helvetica and wrote no **structure tree**. A structure tree is the part of a PDF that says what each piece of the page is (heading, paragraph, form field) and in which order to read it. Without one:

- the forms could not meet **PDF/UA-1** (ISO 14289-1), the standard for accessible PDF files. Checked with veraPDF, a form failed 10 rules (untagged content, no document language, fields outside `Form` tags, no tab order, and more);
- a screen reader could guess a wrong reading order, and the tab order between fields depended on the reader;
- letters outside Western European ones were drawn as `?`, so an applicant named "Nguyễn" could not write their name.

Proposal F09 asked for accessible forms. A feasibility spike on 2026-12-15 (branch `claude/project-thread-eqvqk3`) built all 14 forms with a PDFKit adapter and found:

- all 14 forms **passed veraPDF's PDF/UA-1 check**. Each field sat in its own `Form` element linked to its widget, with a tooltip (`/TU`), the document language and tab order by structure;
- an embedded TrueType font drew and extracted "Nguyễn Thị Minh Khai" correctly;
- Edge, Firefox and Acrobat could fill in, tab through and save the forms. Radio groups were one tab stop with arrow keys inside, as expected;
- a filled form signed through eduSign was flattened by eduSign, and the importer still recognised it and read every value, Unicode included;
- the adapter ran in a browser (built inside Edge), which the Tauri web view and the applicant self-check page ([ADR 0011](0011-applicant-self-check-page.md)) need. It added about 68 KB of compressed code, plus the font files.

The spike also found the limits of PDFKit 0.21's form helpers. They write no appearance streams (what a field looks like before anyone types), cannot set a maximum length, and for PDF/UA-1 they add a PDF/A-1 font entry (`CIDSet`) that veraPDF rejects. All three can be worked around inside the adapter.

Other options were considered. Staying on pdf-lib with only a Unicode font and tooltips was cheaper, but could never pass PDF/UA. Building in Rust or through a server would not run on the self-check page, which works offline in the applicant's browser.

## Decision

We will draw the forms with **PDFKit** and make every built form a **tagged PDF/UA-1** file.

1. A new adapter `adapters/pdfkit/PdfKitFormRenderer.ts` implements `PdfFormRenderer`. It replaces `PdfLibFormRenderer` in both composition roots. pdf-lib stays for **reading** fields (`PdfFormFieldReader`) and for the pdf.js helper copy.
2. The forms embed **one open-licence sans-serif font** (SIL OFL) that covers Latin letters including Vietnamese, in regular, bold and italic. It is bundled with the app (Vite `?url`, offline rule). The spike used DejaVu Sans; the rollout picks the font by size and look.
3. `TextMetrics` measures with that same font through PDFKit, so measuring and drawing agree, kerning included. The `TextMetrics` contract stops naming Helvetica and checks instead that the metrics agree with the renderer.
4. **The layout says what each text is; the adapter only draws it.** `LayoutDocument` gets the document language, and each text item gets a role: heading (with level), paragraph, label, help text, footer decoration, or link. The kernel decides the roles (ports and adapters rule), and the adapter turns them into structure elements or artifacts.
5. Each fillable field gets a `Form` structure element, a tooltip, and appearance streams drawn by the adapter (no ZapfDingbats, so every font is embedded). Pages use tab order by structure (`/Tabs /S`).
6. PDFKit's quirks are fixed inside the adapter and explained there: the hand-written field dictionaries, `font: null` for the browser build, and skipping the `CIDSet`.
7. A test checks the PDF/UA essentials of a built form: `/Lang`, `/Tabs /S`, every widget in a `Form` element, and a `/TU` on every field. veraPDF runs on one built form in CI.

```mermaid
flowchart TD
    D["blankettdefinitioner.xlsx"] --> L["Layout engine (kernel)<br/>positions + role of every text"]
    M["TextMetrics<br/>(PDFKit, embedded font)"] --> L
    L --> R["PdfKitFormRenderer<br/>tags, fields, appearances"]
    R --> P["Tagged PDF/UA-1 form"]
    P --> A["Applicant fills in,<br/>eduSign signs and flattens"]
    A --> I["Importer<br/>(pdf-lib fields, pdf.js text)"]
```

## Consequences

- Screen-reader users can fill in the forms, and the nation can say that the forms meet PDF/UA-1. Applicants can write any Latin letter, such as ễ, ł and ș.
- **Every form gets a new version code**, because the new font is a little wider and some labels wrap differently. Old entries stay in `mallar/index.json`, so forms already handed out stay readable.
- The project uses two PDF libraries: PDFKit writes and pdf-lib reads. There is one more dependency to audit ([ADR 0005](0005-dependency-security-policy.md)).
- The adapter writes field dictionaries and appearances by hand, which is more code to understand than pdf-lib's helpers. Its banner and comments must explain each PDF key it writes.
- The app and the self-check page get bigger: about 68 KB of compressed code plus the font files (a few hundred KB, depending on the font).
- The signed copy that eduSign returns is no longer PDF/UA, because eduSign adds untagged content. That is acceptable, since the tags matter while the applicant fills in the form.
- Mac Preview was not tested in the spike, and is assumed to behave like the other readers.
- Found during the spike and fixed separately: #92 (import fails on Windows) and #93 (eduSign signatures reported as invalid).
- Rollout: see #94.
