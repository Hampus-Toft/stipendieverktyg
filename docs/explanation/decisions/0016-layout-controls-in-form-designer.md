# ADR 0016: Layout controls in the form designer

- **Status:** Accepted
- **Date:** 2026-12-19
- **Decided by:** Hampus Toft
- **Difficulty:** ●●●○○ 3/5 (the second layout pass is 4/5: it touches the layout arithmetic)
- **Issue:** #169
- **Supersedes:** none

> **In plain words:** The forms are still typeset by the app, like a newspaper is typeset by its layout program. This decision gives the editor a few levers on that program: "never leave a headline alone at the bottom of a column", "put our letterhead on top", and "print our seal faintly in the corner". The editor still cannot drag text around, so every form stays tidy, accessible and readable by the scanner.

## Context

When this ADR was written (2026-12-19), the form designer ([ADR 0015](0015-form-designer.md)) let maintainers add and edit rows, but the layout was fully automatic and had almost no settings. Comparing the forms built from `main` with the nation's old paper forms showed:

- no nation logo; the old forms show the two seals and the nation's name above the title, and the Göransson-Sandviken forms show the family coat of arms on both sides of the title;
- headings left alone at the bottom of a page with their rows on the next page, because a heading only checked that 60 pt fitted below it (for example "Make/maka/sambos ekonomiska situation" on the self-declaration);
- a nearly empty last page holding one line of small print (the monitoring form: one page on paper, two built);
- a `pageBreak` row type that existed but was hard to find.

The owner also wanted large seals placed in the corners, partly off the page and partly under the corner markers.

Constraints that mattered:

- Free positioning was rejected in ADR 0015: it breaks the accessible structure ([ADR 0013](0013-tagged-forms-with-pdfkit.md)), consistency, and scan reading.
- Paper copies are read from corner markers, a QR code and the darkness of tick boxes, always in greyscale, so a black-and-white print is the case to design for. Handwriting is not read by the app.
- The forms must stay in one file, `blanketter.json`, so they can be handed to next year's maintainers.
- Nothing was published, so version codes could change freely.

A proof of concept (branch `poc/169-layout-controls`) built all of this and ran the paper end-to-end test with simulated bad photos: two seals 160 mm wide, half off the page under the top-left and bottom-right markers, at 15, 30 and 50 % strength, were read exactly as well as forms without them. At 50 % the seals made labels hard to read for people, so the owner set the limit at 15 %.

## Decision

We will add these layout controls, and only these:

1. **Headings keep their rows.** After a layout pass, a heading whose third row (or last row, in a shorter section) ends on a later page is *orphaned*. The build lays the form out again with a page break before the first orphaned heading, and repeats (at most 10 times). There is no setting; it always applies.
2. **Keep with the row before.** Any row can set `keepWithPrevious`, and the same rule then keeps it on the page of the row above it (for example a "the text does not fit" tick box under a text box).
3. **Images in `blanketter.json`.** A new top-level list `images`: each has a `key`, the picture as a PNG or JPEG `data:` URL (at most 300 KB), its pixel size, and alt text in Swedish and English. The designer gets an image library to add, replace and remove them. `SCHEMA_VERSION` goes to 2.
4. **Header image per form.** A form setting `header` names an image, a placement (`above` the title, `beside` it, or on `bothSides`) and a width in mm. The header always sits below the QR code and above the title. The first image is tagged as a `Figure` with its alt text; the mirrored copy is an artifact.
5. **Watermarks per form.** A form setting `watermarks` is a list. Each names an image, a placement (`center`, or a corner `topLeft`, `topRight`, `bottomLeft`, `bottomRight`), a width in mm, for a corner the share of the image that stays on the page, and a strength. **The strength is at most 15 %** (default 8 %); the build refuses more. Watermarks are drawn first, as artifacts, so everything else lies on top. The designer shows a warning when a form has a watermark: paper copies can get harder to read for the app and for people, so test a printed copy.
6. **Scan marks stay clean.** Each corner marker, the QR code and the footer version code get a white margin of 2 mm drawn over any image. Fillable boxes keep their opaque background, so no image shows inside a field or tick box.
7. **Two style options.** A form's `titleAlign` (`left` or `center`), and `align` (`left` or `center`) on paragraph, bold-text and small-text rows. No fonts, colours or font sizes per row.
8. **Preview help.** The preview draws a dashed line where a `pageBreak` row starts a new page, and warns when the last page holds less than a tenth of a page.

```mermaid
flowchart TD
    J["blanketter.json<br/>+ images, header, watermarks,<br/>titleAlign, align, keepWithPrevious"] --> L1["Layout pass"]
    L1 --> C{"Orphaned heading<br/>or kept row?"}
    C -- "yes" --> B["Add a page break<br/>before it"] --> L1
    C -- "no" --> W["Watermarks drawn first,<br/>white margins around scan marks"]
    W --> R["PdfKitFormRenderer<br/>draws images as Figure or artifact"]
```

Framed groups (a box around several rows) are not part of this decision.

## Consequences

- Forms can carry the nation's identity again, and page breaks look deliberate without the editor having to think about them.
- The layout does more work: a form with orphaned headings is laid out a few extra times. The proof of concept stayed well within the preview's time budget.
- Version codes change for every form whose headings move. That is fine while nothing is published; after publishing, the old entries in `mallar/index.json` keep old forms readable as before.
- `blanketter.json` grows by the size of its images (the 300 KB limit keeps it manageable) and an older app refuses the file (schema version 2).
- The renderer gains one item kind (`image`) and the layout model one too; no new library or port, since PDFKit already draws images.
- The paper end-to-end test gains a case with corner watermarks at the maximum strength, so a later change cannot quietly make reading worse.
- Real prints still have to confirm the simulated results; the scan-mark test sheets for #170 include cells with a large corner seal.
- The nation's logos in good resolution are needed before the shipped `blanketter.json` can use them.

Rollout: see #169.
