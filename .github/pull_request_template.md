<!--
Thanks for contributing! Keep this PR to ONE topic. If you need the word "and"
to describe it, it is probably two PRs. See CONTRIBUTING.md.

PR title format (it becomes the commit message on main):
  type(scope): summary in the imperative
  e.g. "fix(scan): accept photos rotated 180°"
  types: feat, fix, refactor, docs, test, build, ci, chore

NEVER include real applications, names, personnummer or other personal data,
not even in screenshots. Never include secrets.
-->

## What and why

<!-- 2–5 sentences. The diff shows WHAT changed; explain WHY. -->

Closes #

## Type of change

- [ ] Bug fix
- [ ] New feature (behind a feature toggle if it spans several PRs)
- [ ] Refactoring (no behaviour change)
- [ ] Documentation
- [ ] Chore / CI / dependencies

## Feature toggle

<!-- Delete the lines that do not apply. -->
- Not needed: this PR is complete on its own.
- Behind toggle `<name>`, still **off** by default. Part of #<issue>, step <n> of <m>.
- This PR turns toggle `<name>` on / removes toggle `<name>`.

## How was this tested?

<!-- Tests added or changed, and what you checked by hand in the app. -->

## Screenshots

<!-- Required for any visible change. Use only sample data (test/fixtures/exempel). -->

## Notes for the reviewer

<!-- Where to start reading; anything deliberately left for a later PR. -->

## Checklist

- [ ] One topic only, and small enough to review in one sitting
- [ ] Tests added or updated in this PR; `npm test` and `npm run typecheck` pass
- [ ] Unfinished work is behind a feature toggle that is off by default
- [ ] New or changed code has its banner and TSDoc comments; docs/ADR updated if behaviour, a dependency or a decision changed
- [ ] Code is English and ASCII-only; every user-facing text is a key in `en.json` with its Swedish translation in `sv.json`
- [ ] No personal data, real applications or secrets anywhere in the PR
