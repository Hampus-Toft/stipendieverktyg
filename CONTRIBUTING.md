# Contributing to Stipendieverktyg

Thank you for helping! This page lists the steps. Why we work this way is
recorded in [ADR 0002: Contribution workflow](docs/explanation/decisions/0002-contribution-workflow.md).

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
The labels themselves are kept only in GitHub, so there is no copy to go out of date:
see [the repository's labels page](https://github.com/Hampus-Toft/stipendieverktyg/labels).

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

Lay out lists so the next item adds one line
([ADR 0009](docs/explanation/decisions/0009-list-layout.md)): end every list
written over several lines with a comma after its last item, and write arrays,
objects and import lists with more than three items one item per line.
`npm test` checks it.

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

Code, comments, identifiers and translation keys are English. Identifiers, file
names and translation keys use only ASCII letters and digits. Every text file is
saved as UTF-8 with LF line endings (`.editorconfig`, `.gitattributes`), so å, ä
and ö may be written as themselves where they are data, such as a word matched in
the user's documents; `app/test/encoding.test.ts` checks it
([ADR 0007](docs/explanation/decisions/0007-utf8-source-files.md)). Every text a user can see is a key such as
`build-main-button-buildForms` (`<procedure>-<window>-<element>-<name>`), written
first in English in `app/src/locales/en.json` and translated in
`app/src/locales/sv.json` in the same PR. Swedish text the user sees appears only in `sv.json`. See
[ADR 0004](docs/explanation/decisions/0004-english-source-language.md).

## 6. Recurring tasks with Claude Code

If you use [Claude Code](https://docs.claude.com/en/docs/claude-code/overview), the
project skills in `.claude/skills/` follow these steps for you: `open-pull-request`,
`ship-pr-stack`, `add-ui-text`, `make-test-applications`, `commit-on-local-checkout`,
`write-adr`, `write-proposal-report` and `plan-adr-rollout`. They point to this file
and the ADRs instead of copying them, so when a rule changes, change it here and
check the skill that uses it in the same PR.

## 7. Review

Reviewers check: one topic, tests, architecture rules, unfinished work behind a
toggle, readable for a first-year student, user-facing texts as translation keys, no personal
data. Mark optional comments with `nit:` or `suggestion:`.
