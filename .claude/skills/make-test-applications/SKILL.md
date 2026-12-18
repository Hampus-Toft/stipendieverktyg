---
name: make-test-applications
description: Generate synthetic scholarship applications (filled, signed with test certificates, with attachments) as test cases, and a print pack with a shot list for photographing paper copies. Use when a feature needs sample applications, a new defect case, or photos of printed forms.
---

# Make synthetic test applications

No real applications exist for development, on paper or digital, and none may
ever be used (CONTRIBUTING.md, "Never share personal data"). Every test
application is generated: invented people, forms built from the test
definitions, signatures from test certificates made on the spot. ADR 0014
records why the self-check page is proven on this generated set. **Read it
and the files below first.**

| File in `app/` | What it is |
|---|---|
| `test/support/applications.ts` | Helpers: `buildTestProject`, `fillForm`, `sign`, `textPdf`, `photo` |
| `test/support/applicationCases.ts` | The cases: one complete application per language and one per defect, each with its exact expected result |
| `test/adapters/generatedApplications.e2e.test.ts` | Runs the self-check over every case and compares with the expected result |
| `scripts/make-test-applications.ts` | Writes the cases to a folder, plus `print-pack.pdf` and `SHOTS.md` |

## 1. Rules that never bend

- **Invented people only.** Use the invented applicant and witnesses in
  `applicationCases.ts` (Test Testsson, Vera Vittne, ...) or invent new ones
  just as obviously fake. A personnummer must be invented too; when the case
  needs a valid one, check it with `personnummerProblem` in
  `src/kernel/import/checks.ts`.
- **Never a real signature.** Signatures come only from the self-signed test
  certificates `sign()` makes while the test runs. Never put a real eduSign
  signature in the repository, the owner's included, and never ask for one.
  If something can only be tested with a real signature, it needs a signing
  bypass or a test certificate, not a real file.
- **Real document excerpts stay out of the repository.** The owner can print
  excerpts of required documents (Ladok transcript, personbevis, membership
  proof) to PDF for you to learn their layout and keywords. Use them to write
  invented equivalents with `textPdf` or `photo`; do not commit the excerpts
  themselves, and do not quote personal details from them anywhere.

## 2. Add a case

1. Start from `application(...)` in `applicationCases.ts`: a complete,
   signed application with attachments. Change **one** thing, so the defect
   shows once.
2. Give it an ASCII `id` (the folder name, e.g. `witness-name-missing`) and a
   one-line `what`.
3. Write the **exact** expected result: `complete`, and every warning with
   its result (`problem` or `couldNotConfirm`). No more, no fewer: the test
   fails on an extra warning too. Mistaking a faulty application for a valid
   one is the worse error, because the applicant cannot be helped later.
4. Run the e2e test: `npx vitest run test/adapters/generatedApplications.e2e.test.ts`.

A new helper (a new attachment kind, a different signing order) goes in
`applications.ts` with a TSDoc comment.

## 3. Make the files and the print pack

```bash
cd app && npx tsx scripts/make-test-applications.ts <output folder>
```

This writes one folder per case, `print-pack.pdf` (the cases in `PRINTED`)
and `SHOTS.md` (each page, the light and angle conditions in `SHOTS`, and how
to name the photos). To change what is photographed, edit `PRINTED` or
`SHOTS` in the script, not the output.

The owner reviews code, not functionality, so give them the output, not
instructions to run it: copy `print-pack.pdf` and `SHOTS.md` somewhere they
can open (or attach them to the issue) and tell them what to print. They
print and photograph the pages in the listed conditions (light, angle,
portrait and landscape). The photos are for the desktop paper-form import;
the self-check page has no paper reader.

## 4. Check

- `npm run typecheck` and the e2e test pass; then the checks in CLAUDE.md,
  "Before you finish".
- Search the diff for anything real: names, personnummer, logins, e-mail
  addresses, signatures. Only the invented ones may appear.
