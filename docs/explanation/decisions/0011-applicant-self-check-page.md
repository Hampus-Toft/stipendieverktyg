# ADR 0011: An offline self-check page that never calls an incomplete application complete

- **Status:** Accepted; rule 9 (the trial on the previous term's applications) superseded by [ADR 0014](0014-prove-self-check-on-generated-applications.md)
- **Date:** 2026-12-15
- **Decided by:** Hampus Toft
- **Difficulty:** ●●●○○ 3/5 (the third composition root is the hard part; the three results of a check are 2/5)
- **Issue:** #82
- **Proposal:** feature proposal F02, "Applicant self-check page"
- **Supersedes:** none

> **In plain words:** Think of packing for a trip with a checklist. A good checklist only lets you tick "passport" when you have actually seen the passport in your bag. If you are not sure, the line stays unticked, because the airport will not let you go home and fetch it.

## Context

When this ADR was written (2026-12-15), every check of an application ran after the deadline, on the committee's computer, during the import. The import already knew exactly what was wrong, for example `witness 2 (…) has not signed` or `personal identity number: wrong check digit`, but the applicant never saw it. The committee did not contact applicants about incomplete or invalid applications: it had no resources to act as customer support, so the applicant was responsible for following the guidelines, helped by a prefilled example application. Many applications were incomplete, and an incomplete application risked being discarded.

The kernel (`app/src/kernel/`) ran without Node, Tauri or a browser API ([ARCHITECTURE.md](../../ARCHITECTURE.md), section 8), and every import warning was already a translation key with parameters (`msg(key, params)`, [ADR 0004](0004-english-source-language.md)), not a finished sentence. So the same checks could run in a web browser.

Four constraints mattered:

1. **Both kinds of mistake matter, but the costs differ.**
   - A *false "complete"*: the page says an application is complete when it lacks something vital. The applicant sends it, the committee cannot handle it, and nobody tells the applicant. Nothing can be fixed afterwards. This is the worse mistake.
   - A *false alarm*: the page flags a valid application. The applicant can still send it, or contact the committee for help. This is bad for trust, but it can be recovered from.

   Several import checks were guesses, made for a reviewer who looks at the file anyway: attachments were recognised by words in their text (`DOC_TYPES` in `kernel/import/classify.ts`), so a photographed transcript was not recognised; names were matched word by word (`samePerson` in `kernel/import/checks.ts`); and an international student without a Swedish personal identity number got `must be 12 digits`. A guess can be wrong in both directions.
2. **Requirements differ per scholarship.** Some scholarships ask for proof, for example of family ties, of birthplace in the region or of nation membership, and others do not. The definitions workbook listed required attachments per *form* (the `kräver` column on the *Blanketter* sheet), but not per scholarship, and the one scholarship-specific rule was written in code (`checkGoranssonSandvikenThesis` in `kernel/import/inspectFile.ts`).
3. **Applications contain personal data** (names, personal identity numbers, finances). An upload server would need hosting, sign-in and a data processing agreement, which a volunteer organisation cannot maintain.
4. **Page size.** pdf.js, PKI.js and pdf-lib together are a few megabytes. That is large for a web page, and the nation's website might limit file sizes.

## Decision

We will build an **applicant self-check page**: static files, published next to the forms, that run the committee's own import checks in the applicant's browser. The rules:

1. **Same code, new composition root.** The page uses the kernel's `inspectFile` and `summariseApplicant`, through a third composition root, `src/composition/selfcheck.ts`, with a read-only file system over the dropped files. Scanned and photographed paper forms are not read (OpenCV and zxing are left out to keep the page small).
2. **Nothing leaves the device.** No upload, no server, no analytics, no request to any network address while checking. The page says so, and a test checks that a run makes zero network requests.
3. **Every check has three possible results:** *confirmed*, *problem*, or *could not confirm*. A check reports *confirmed* only on certain evidence, for example a signature that the signature check accepts, or a required field that is filled in. A guess never gives *confirmed*: an attachment that is a photo, a name that only partly matches, or a file the page cannot read gives *could not confirm*.
4. **"Complete" only when everything required is confirmed.** The page says "complete, as far as this page can check" only when every required item (fields, signatures, attachments, and the proofs for each ticked scholarship) is *confirmed* and there is no *problem*. Anything else is shown as a list of points to fix or to check by hand. A paper form, an unknown form version or an unreadable file always prevents "complete".
5. **No warning is silently hidden.** The kernel gets a table that maps every import warning to *problem* or *could not confirm*, with an applicant-facing text key that says what to do (for example "Send the file to Lars through eduSign"). A test fails when an import warning is missing from the table, so every new check gets a deliberate decision. When in doubt, a warning is *could not confirm*, never left out.
6. **Texts say what to do.** Each point tells the applicant how to fix it and points to the guidelines and the prefilled example application. A *problem* text also says that an applicant who believes the page is wrong may contact the committee.
7. **Not a decision on the scholarship.** The page always says that "complete" is a completeness check by a program, not a decision on eligibility or on the grant.
8. **Per-scholarship requirements come from the definitions workbook.** For each scholarship the applicant ticks, the page checks the required documents and shows the scholarship's reminder text (which proofs are valid). How the requirements and the document kinds are described is decided separately, in its own ADR. Until then, the page checks only the form's `kräver` column.
9. **Proved on real applications before it is published.** Before the page is first published, and after any change to the table in rule 5, the committee runs it on its own computer over the previous term's applications and counts two things: applications the committee could not handle that the page calls "complete" (the target is zero), and accepted applications that get a *problem* (each one is looked at, and the check is fixed or moved to *could not confirm*). Real applications never leave the committee's computer and never go into the repository (CONTRIBUTING.md, "Never share personal data").
10. **Size is measured, not guessed.** The build reports the page's size, and a test fails above a budget set in the pull request that adds the page. A large page is an accepted risk (see *Consequences*).

```mermaid
flowchart TD
    F["Applicant drops files<br/>on the page"] --> K["Kernel import checks<br/>(same code as the committee's)"]
    K --> C["Each required item:<br/>confirmed, problem or could not confirm"]
    C --> Q{"Everything required confirmed<br/>and no problem?"}
    Q -- "yes" --> G["'Complete, as far as this page can check'<br/>(not a decision on the scholarship)"]
    Q -- "no" --> P["List of points, each saying what to do,<br/>plus the reminders for ticked scholarships"]
```

## Consequences

- Applicants can find and fix the most common mistakes (a witness who has not signed, an unsigned form, an empty required field, a missing proof for a ticked scholarship) before the deadline, so fewer applications are lost as incomplete. The committee still does not act as customer support; the page supports the rule that the applicant is responsible.
- The page cannot drift from the committee's rules, because it runs the same kernel code. The table in rule 5 is the only place where the two differ, and it is tested.
- Because guesses never confirm anything, some complete applications will not reach "complete" (for example when a transcript is attached as a photo). The page then asks the applicant to check that point by hand. That is the price of never calling an incomplete application complete.
- Every new import warning needs an entry in the table and an applicant text in English and Swedish. That is a small extra step in each pull request that adds a check.
- The project rule "only `composition/tauri.ts` and `composition/node.ts` create adapters" (CLAUDE.md, `test/architecture.test.ts`) gains a third file, `composition/selfcheck.ts`. Swapping a library then means one line in each of three composition roots.
- **Accepted risk: page size.** The page will be a few megabytes, because pdf.js, PKI.js and pdf-lib are bundled so it works offline. If the nation's website cannot host it, GitHub Pages or any static host can; the size is measured in the pull request that adds the page. If it ever grows too large, the first options are to drop pdf-lib by reading fields with pdf.js, or to load the signature check only when a file has signatures.
- Rule 8 needs a second decision: how document kinds (for example a personbevis from Skatteverket, a Ladok transcript, a nation membership record) and the per-scholarship requirements and reminder texts are described in the definitions workbook. It gets its own ADR.
- Rollout: planned as a main issue with one sub-issue per pull request once this ADR is merged.
