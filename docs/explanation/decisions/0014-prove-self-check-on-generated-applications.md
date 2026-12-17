# ADR 0014: Prove the self-check page on generated applications first

- **Status:** Accepted
- **Date:** 2026-12-16
- **Decided by:** Hampus Toft
- **Difficulty:** ●○○○○ 1/5
- **Issue:** #126
- **Supersedes:** rule 9 of [ADR 0011](0011-applicant-self-check-page.md) (the trial "over the previous term's applications" before the page is first published). The rest of ADR 0011 is unchanged.

> **In plain words:** A driving school cannot wait for a real accident to test its brakes. It tests them on a closed track with obstacles it placed on purpose, and then keeps an eye on the first real drives.

## Context

When this ADR was written (2026-12-16), [ADR 0011](0011-applicant-self-check-page.md), rule 9, said that the committee must run the self-check page over the previous term's applications before the page is first published. Two facts made that impossible:

- The previous term's applications were filled in on the old paper forms. The page does not read paper forms (ADR 0011, rule 1), so it would answer "check this yourself" for all of them and prove nothing.
- No application had yet been made on the new digital forms, so there was nothing real to run it on.

Real applications also may not leave the committee's computer or go into the repository (CONTRIBUTING.md, "Never share personal data"). The step that publishes the page, #91, could therefore never pass its gate.

## Decision

We will prove the page in two stages:

1. **Before the page is first published, a generated test set.** A script makes applications on the current forms with invented people: complete applications signed by the applicant and the witnesses with test certificates, and at least one application for every defect the import can find. Each one has its expected result. A test in the repository runs the page's checks over the set and fails if a defective application is called "complete", or if an expected problem is missed. The step that publishes the page (#91) merges only when this test passes. Because the set lives in the repository, it checks every later change too.
2. **Before the page is announced to applicants, the first real term.** The committee runs the page on its own computer over the first term's applications made on the new forms. It counts what rule 9 of ADR 0011 counted: applications the committee could not handle that the page calls "complete" (the target is zero), and accepted applications that get a *problem* (each one is looked at, and the check is fixed or moved to *could not confirm*). Real applications still never leave the committee's computer.

A change to the table of warning results (ADR 0011, rule 5) updates the generated set in the same pull request.

## Consequences

- The page can be published without real applications, and its behaviour on every known defect is written down and tested.
- A generated set only contains the mistakes someone thought of. Stage 2 is there to catch the rest, so the page should not be announced widely before it.
- Test certificates are not eduSign's, so the generated set cannot test eduSign-specific signature details. Those stay covered by the sample applications in `app/test/fixtures/exempel`.
- Rollout: the generated set is #127; #91 (PR #125) depends on it.
