# Contributing to Stipendieverktyg

Thank you for helping! This page is the short version. The reasoning, examples
and mock-ups are in
[`docs/reports/process/contribution-standards.html`](docs/reports/process/contribution-standards.html),
and how to write code comments and docs is in
[`docs/reports/process/code-documentation-standards.html`](docs/reports/process/code-documentation-standards.html).

## Never share personal data

Scholarship applications contain names, personnummer and financial details.
**Never** put a real application, a real review workbook, or a screenshot of
real applicants in an issue, a pull request, a commit or a test fixture. Use the
samples in `app/test/fixtures/exempel` or invent data. Report security problems
privately via *Security → Report a vulnerability*, not in a public issue.

## 1. Start with an issue

Pick the matching form when you open an issue: bug, feature, improvement or
documentation. Describe the problem before the solution. One problem per issue.

Labels: one `type:`, at least one `area:`, and a `status:` until work starts.
The full list is in [`.github/labels.yml`](.github/labels.yml).

## 2. Work on a short-lived branch from `main`

We use trunk-based development: `main` is always releasable, and every change
reaches it through a pull request with green CI. Branches live hours to a few
days.

```bash
git switch main && git pull
git switch -c fix/123-upside-down-scan     # type/short-description
```

## 3. One topic per pull request

- If you need the word "and" to describe the PR, split it.
- Aim for under 200 changed lines (tests and lock files excluded).
- Tests go in the same PR as the code. Refactorings go in their own PR.
- Every PR leaves `main` building, tested and releasable.

**PR title** (it becomes the commit message, because we squash-merge):

```
type(scope): summary in the imperative
```

Types: `feat`, `fix`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`.
Scopes match the `area:` labels, e.g. `fix(scan): accept photos rotated 180°`.
Add `!` for a breaking change: `feat(import)!: …`.

Fill in the pull request template. Before pushing, in `app/`:

```bash
npm run typecheck
npm test
```

## 4. Features that need several PRs: feature toggles

The **first** PR adds a feature toggle that is **off by default**, plus a test
that the app behaves exactly as before when it is off. Every later PR for the
feature stays behind the toggle, so it can be merged and reviewed on its own.
Then, each in its own PR: turn the toggle on by default, and one release later
remove the toggle. Plan the PRs in the feature's issue.

## 5. Language and text

Code, comments, identifiers and translation keys are English and use only ASCII
characters. Every text a user can see is a key such as
`build-main-button-buildForms` (`<procedure>-<window>-<element>-<name>`), written
first in English in `app/src/locales/en.json` and translated in
`app/src/locales/sv.json` in the same PR. Å, ä and ö appear only in `sv.json`.

## 6. Review

Reviewers check: one topic, tests, architecture rules, unfinished work behind a
toggle, readable for a first-year student, user-facing texts as translation keys, no personal
data. Mark optional comments with `nit:` or `suggestion:`.

## One-time setup for maintainers

Create the labels (needs the GitHub CLI, run from the repository root):

```bash
gh label create "type: bug" --color d73a4a --description "The app does something wrong" --force
gh label create "type: feature" --color a2eeef --description "New behaviour" --force
gh label create "type: refactor" --color c5def5 --description "Cleaner code, same behaviour" --force
gh label create "type: docs" --color 0075ca --description "Documentation only" --force
gh label create "type: chore" --color fef2c0 --description "Build, CI, tooling" --force
gh label create "type: dependencies" --color 0366d6 --description "Dependency updates" --force
gh label create "type: security" --color b60205 --description "Fix for a vulnerability (report privately first)" --force
gh label create "area: build-forms" --color bfd4f2 --description "Building the fillable PDF forms" --force
gh label create "area: import" --color bfd4f2 --description "Reading submitted applications" --force
gh label create "area: scan" --color bfd4f2 --description "Paper scans and photos" --force
gh label create "area: review-workbook" --color bfd4f2 --description "The Excel review workbook" --force
gh label create "area: ui" --color bfd4f2 --description "The app window" --force
gh label create "area: architecture" --color bfd4f2 --description "Ports, adapters, composition roots" --force
gh label create "area: ci-release" --color bfd4f2 --description "CI, releases, installers" --force
gh label create "status: needs triage" --color ededed --description "Not looked at yet" --force
gh label create "status: needs info" --color d4c5f9 --description "Waiting for the reporter" --force
gh label create "status: ready" --color 0e8a16 --description "Understood and accepted; anyone may pick it up" --force
gh label create "status: blocked" --color e99695 --description "Waiting on something else" --force
gh label create "good first issue" --color 7057ff --description "Good for a new contributor" --force
gh label create "help wanted" --color 008672 --description "Extra attention is needed" --force
gh label create "feature-toggle" --color f9d0c4 --description "Work behind a feature toggle, including its removal" --force
gh label create "breaking change" --color fbca04 --description "Old forms or project folders stop working" --force
```

Repository settings (section 8 of the contribution standards report): protect
`main` with a ruleset (pull request required, CI `test` check required, linear
history, no force pushes), allow squash merge only, delete branches after merge,
and turn on private vulnerability reporting.
