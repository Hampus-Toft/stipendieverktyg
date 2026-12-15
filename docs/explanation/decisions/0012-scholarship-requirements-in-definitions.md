# ADR 0012: Scholarship requirements are data in the definitions workbook

- **Status:** Accepted
- **Date:** 2026-12-15
- **Decided by:** Hampus Toft
- **Difficulty:** ●●○○○ 2/5
- **Issue:** #84
- **Supersedes:** none

> **In plain words:** A recipe book lists the ingredients next to each recipe, not in the cook's head. If one dish needs saffron, the page for that dish says so, and anyone who can read the book can add a new dish without asking the cook.

## Context

When this ADR was written (2026-12-15), the definitions workbook (`blankettdefinitioner.xlsx`) listed required attachments per *form*, in the `kräver` (requires) column of the *Blanketter* sheet; the application forms required `sjalvdeklaration; ladok_intyg`. The *Stipendier* sheet listed the scholarships an applicant can tick (columns `nyckel`, `svenska`, `english`); a ticked scholarship became the field `stip_<nyckel>` on the form.

Three things were missing:

1. **Requirements per scholarship.** Some scholarships ask for proof that others do not, for example of family ties, of birthplace in the region, or of nation membership. There was no place to say so. The one such rule was written in code (`checkGoranssonSandvikenThesis` in `app/src/kernel/import/inspectFile.ts`).
2. **New kinds of document.** The app recognised an attachment by words in its text, from a keyword list in code (`DOC_TYPES` in `app/src/kernel/import/classify.ts`): Ladok transcripts, personbevis from Skatteverket, school-leaving certificates. A new kind, such as a nation membership record, needed a code change.
3. **A reminder for the applicant.** [ADR 0011](0011-applicant-self-check-page.md) (the applicant self-check page) needed a text per scholarship saying which proofs are valid.

The requirements had not been changed since the workbook was created, so the committee could still choose how to describe them. The app could only read the text of PDF files. It read no text from pictures, scans without text, or word processor files (Microsoft Word, Google Docs exported as a file, OpenDocument). Yet some proofs normally came in those formats: nation membership, which many scholarships require, was usually proved with a screenshot of the membership app on a phone.

## Decision

We will describe document kinds and scholarship requirements in the definitions workbook, not in code:

1. **A new sheet, *Dokumenttyper*** (document kinds), one row per kind, with the columns `nyckel` (key, for example `personbevis`), `svenska` and `english` (the name shown to people), `nyckelord` (keywords: words separated by `;`, any of which in a document's text identifies the kind), and `filformat` (accepted file formats, separated by `;`, from a fixed list: `pdf`, `bild` for pictures and screenshots, `word` for word processor files; empty means `pdf`). Which file endings belong to each format (for example `.jpg`, `.png`, `.heic` for `bild`; `.docx`, `.doc`, `.odt` for `word`) is kept in code, because it is technical and the same for every kind. Nation membership could, for example, accept `pdf; bild`. It replaces the attachment kinds in `DOC_TYPES`. The old paper versions of our own forms stay in code, because they describe the app's forms, not the applicant's documents.
2. **Three new columns on the *Stipendier* sheet:** `kräver` (the document kinds required when the scholarship is ticked, separated by `;`, as on the *Blanketter* sheet), and `påminnelse_svenska` and `påminnelse_english` (a reminder for the applicant, for example "When you apply for this scholarship, attach proof of birthplace. Valid proofs are …"). All three may be empty.
3. **A ticked scholarship adds its requirements.** The import and the self-check page require the union of the form's `kräver` and the `kräver` of every ticked scholarship. A missing kind gives a warning that names the scholarship. The reminder is shown on the self-check page whenever the scholarship is ticked, even when a matching document was found, and the review workbook lists it for the reviewer.
4. **The build checks the names.** Building forms stops with a clear error when a `kräver` column names a kind that is not on the *Dokumenttyper* sheet, so a typo cannot silently drop a requirement.
5. **The rules travel with the form.** The build writes the kinds and requirements into the form's entry in `mallar/index.json` as new optional keys. The import and the page use the rules that were valid when the form was built. Older entries without these keys still load and fall back to the keyword list that was in code.
6. **Only PDF text is checked automatically.** A document kind is identified, and can be *confirmed*, only from the text of a PDF. A file in any other format (a picture, a scan without text, a word processor file) is never identified as a kind. When a required kind is not found and the applicant has such files, the result is *could not confirm* (ADR 0011, rule 3), with a hint that depends on the formats the kind accepts:
   - if the kind accepts the file's format (for example a screenshot for nation membership), the hint explains that the website cannot check this kind of file, and asks the applicant to make sure it shows what the reminder text describes;
   - if it does not, the hint asks the applicant to attach the document in an accepted format, for example as a PDF.

   Adding a new format to the fixed list (for example spreadsheets) is a code change: a file ending list and a hint text in both languages.

```mermaid
flowchart TD
    D["Dokumenttyper sheet<br/>(kinds and keywords)"] --> B["Build forms"]
    S["Stipendier sheet<br/>(kräver, reminder texts)"] --> B
    F["Blanketter sheet<br/>(kräver per form)"] --> B
    B --> I["mallar/index.json<br/>(rules stored with each form version)"]
    I --> M["Import: warnings for reviewers"]
    I --> P["Self-check page:<br/>points and reminders for applicants"]
```

## Consequences

- The committee can add a requirement, a reminder or a new kind of document by editing the workbook and building the forms again, without a programmer.
- The hard-coded Göransson-Sandviken rule can become a reminder text on the *Stipendier* sheet and be removed from the code.
- An application whose proof is in a format other than PDF (such as a membership screenshot) can never be *confirmed* complete by the self-check page; the applicant gets a hint and checks that point by hand. This follows ADR 0011: a guess never confirms anything.
- Keywords are still a guess. A badly chosen keyword can identify the wrong document, so a kind found by keyword alone counts as *confirmed* on the self-check page only if the committee is confident in its keywords; this is checked in the trial on real applications (ADR 0011, rule 9).
- Changing the definitions changes the version code of the forms that use them, as any change to the definitions does, and old versions stay readable through their entries in `mallar/index.json`.
- `docs/ARCHITECTURE.md` and the *Läs mig* sheet of the workbook must describe the new sheet and columns, and `app/test/fixtures/blankettdefinitioner.xlsx` needs them for the tests.
- Rollout: planned together with ADR 0011's rollout, as sub-issues that come before the self-check page checks scholarships.
