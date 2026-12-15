# ADR 0011: An offline self-check page for applicants that only warns when it is sure

- **Status:** Proposed
- **Date:** 2026-12-15
- **Decided by:** Hampus Toft
- **Difficulty:** ●●●○○ 3/5 (the third composition root is the hard part; the rules for warnings are 2/5)
- **Issue:** #82
- **Proposal:** feature proposal F02, "Applicant self-check page"
- **Supersedes:** none

> **In plain words:** Think of the "check your answers" page in a tax return, or the scale at the airport check-in where you weigh your own suitcase before you queue. It tells you "too heavy" only when the scale is certain. It never tells you that you may not fly; the airline still decides at the desk.

## Context

When this ADR was written (2026-12-15), every check of an application ran after the deadline, on the committee's computer, during the import. The import already knew exactly what was wrong, for example `witness 2 (…) has not signed` or `personal identity number: wrong check digit`, but the applicant never saw it. The committee did not contact applicants about incomplete or invalid applications: it had no resources to act as customer support, so the applicant was responsible for following the guidelines, helped by a prefilled example application. Many applications were incomplete, and an incomplete application was simply not considered.

The kernel (`app/src/kernel/`) ran without Node, Tauri or a browser API ([ARCHITECTURE.md](../../ARCHITECTURE.md), section 8), and every import warning was already a translation key with parameters (`msg(key, params)`, [ADR 0004](0004-english-source-language.md)), not a finished sentence. So the same checks could run in a web browser.

Four constraints mattered:

1. **A false alarm is worse than a missed problem.** If the page tells an applicant that a valid application is wrong, the applicant may change a correct file, give up, or contact the committee, which does not answer such questions. A missed problem costs no more than it did before the page existed: the committee still finds it during the import. Several import checks were guesses, made for a reviewer who looks at the file anyway:
   - attachments were recognised by words in their text (`DOC_TYPES` in `kernel/import/classify.ts`), so a photographed transcript was "missing";
   - names were matched word by word (`samePerson` in `kernel/import/checks.ts`), so a witness who signed under another form of their name "had not signed";
   - an international student without a Swedish personal identity number got `must be 12 digits`.
2. **Requirements differ per scholarship.** Some scholarships ask for proof of family ties or of birthplace in the region, others do not. The definitions workbook had a `kräver` (requires) column per *form*, but it was empty for every published form, and the one scholarship-specific rule was written in code (`checkGoranssonSandvikenThesis` in `kernel/import/inspectFile.ts`). Which scholarships an applicant is eligible for is the committee's judgement, not a rule a program can check.
3. **Applications contain personal data** (names, personal identity numbers, finances). An upload server would need hosting, sign-in and a data processing agreement, which a volunteer organisation cannot maintain.
4. **Page size.** pdf.js, PKI.js and pdf-lib together are a few megabytes. That is large for a web page, and the nation's website might limit file sizes.

## Decision

We will build an **applicant self-check page**: static files, published next to the forms, that run the committee's own import checks in the applicant's browser. The rules:

1. **Same code, new composition root.** The page uses the kernel's `inspectFile` and `summariseApplicant`, through a third composition root, `src/composition/selfcheck.ts`, with a read-only file system over the dropped files. Scanned and photographed paper forms are not checked (OpenCV and zxing are left out to keep the page small); the page asks for the digital form instead.
2. **Nothing leaves the device.** No upload, no server, no analytics, no request to any network address while checking. The page says so, and a test checks that a run makes zero network requests.
3. **Shown only when certain (an allow-list).** The kernel gets a list of the import warnings an applicant may see. Each entry is a warning key plus an applicant-facing text key that says what to do ("Send the file to Lars through eduSign"). A warning that is not on the list is **not shown on the page**; the committee still sees it in the import. A test fails when a new import warning is neither on the list nor explicitly marked hidden, so every new check gets a deliberate decision.
4. **A warning may go on the list only if it cannot fire on a valid application.** Typical examples: no signature at all, a signature that is broken or was changed after signing, a required field that is empty. A guess (attachment recognised by keywords, a name match, a personal identity number format, anything about paper scans) is either hidden or worded as a question that cannot be read as "invalid", for example "We could not find your transcript among the files. If you added it as a photo, you can ignore this."
5. **Never a verdict.** The page has two results: "nothing to fix that we can see" and "please look at these points". It never says that an application is invalid, rejected or not eligible, and it always says that a green result is not a decision and that eligibility for each scholarship (for example proof of birthplace or family ties) is checked by the committee.
6. **Per-scholarship requirements come only from the definitions.** The page checks the attachments a form lists in its `kräver` column and nothing more. It never guesses which scholarship an applicant is aiming for.
7. **Proved on real applications before it is published.** Before the page is first published, and after any change to the allow-list, the committee runs it on its own computer over the previous term's applications. Any point the page would show on an application the committee accepted counts as a false alarm, and the target is zero. Real applications never leave the committee's computer and never go into the repository (CONTRIBUTING.md, "Never share personal data").
8. **Size is measured, not guessed.** The build reports the page's size, and a test fails above a budget set in the pull request that adds the page. A large page is an accepted risk (see *Consequences*).

```mermaid
flowchart TD
    F["Applicant drops files<br/>on the page"] --> K["Kernel import checks<br/>(same code as the committee's)"]
    K --> W["All warnings"]
    W --> L{"On the applicant<br/>allow-list?"}
    L -- "yes" --> A["Shown with an applicant text<br/>that says what to do"]
    L -- "no" --> H["Not shown on the page<br/>(the committee still sees it)"]
    A --> R["Result: 'please look at these points'<br/>or 'nothing to fix that we can see'<br/>(never 'invalid')"]
    H --> R
```

## Consequences

- Applicants can find and fix the most common mistakes (a witness who has not signed, an unsigned form, an empty required field) before the deadline, so fewer applications are lost as incomplete. The committee still does not contact applicants; the page supports the rule that the applicant is responsible, it does not replace it.
- The page must answer its own questions: every text says what to do, and it points to the guidelines and the prefilled example application, never to the committee as a help desk.
- The page cannot drift from the committee's rules, because it runs the same kernel code. The allow-list is the only place where the two differ, and it is tested.
- The project rule "only `composition/tauri.ts` and `composition/node.ts` create adapters" (CLAUDE.md, `test/architecture.test.ts`) gains a third file, `composition/selfcheck.ts`. Swapping a library then means one line in each of three composition roots.
- The page will miss problems on purpose. Missing a problem costs no more than having no page; a false alarm costs trust. When in doubt, a warning stays off the list.
- Every new import warning needs a decision (on the list or hidden) and, if shown, an applicant text in English and Swedish. That is a small extra step in each pull request that adds a check.
- **Accepted risk: page size.** The page will be a few megabytes, because pdf.js, PKI.js and pdf-lib are bundled so it works offline. If the nation's website cannot host it, GitHub Pages or any static host can; the size is measured in the pull request that adds the page. If it ever grows too large, the first options are to drop pdf-lib by reading fields with pdf.js, or to load the signature check only when a file has signatures.
- The kernel's scholarship-specific rule in code (`checkGoranssonSandvikenThesis`) and the unused `kräver` column suggest that per-scholarship requirements belong in the definitions workbook. That is not decided here; it needs its own issue and ADR if it is wanted.
- Rollout: planned as a main issue with one sub-issue per pull request once this ADR is accepted.
