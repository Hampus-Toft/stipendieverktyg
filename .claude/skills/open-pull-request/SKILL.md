---
name: open-pull-request
description: Branch, commit and open a pull request the way CONTRIBUTING.md requires (issue first, one topic, Conventional title, PR template, labels, real squash message). Use whenever a change is ready to push, and as the last step of the write-adr, write-proposal-report and plan-adr-rollout skills.
---

# Open a pull request

The rules are in `CONTRIBUTING.md` and `.github/pull_request_template.md`, and
the reasons in ADR 0002. **Read them first**; they win over this skill.

## 1. Issue first

There must be an open issue for the change, created with an issue form and
labelled: one `type:`, at least one `area:`, and a `status:` until work starts
(CONTRIBUTING.md, section 1). If there is none, create it first (see the
`plan-adr-rollout` skill, steps 3 and 4, for filling a form through the API). Set its
status to `status: ready` or remove the status label when work starts.

## 2. One topic

If the PR needs "and" to describe it, split it. Aim for under 200 changed
lines, not counting tests and lock files. Do not mix a refactoring with a
behaviour change. Do not touch other people's open PRs or branches.

A security fix changes one dependency per PR and names the advisory, whether
the app could reach it, and the fix (ADR 0005).

## 3. Branch

From the default branch (check with
`gh api repos/{owner}/{repo} --jq .default_branch`; the active base may differ,
so also check which branch recent PRs target):

```bash
git switch -c <type>/<issue>-<short-description>   # e.g. docs/47-claude-skills
```

## 4. Commit

The repository squash-merges, so the commit message becomes the one commit on
the main branch. Write it as:

```
type(scope): summary in the imperative, under 72 characters

What changed and why, in plain sentences, wrapped at about 72 columns.
Mention anything a reviewer would otherwise wonder about.

Closes #NN
```

- `type` is one of `feat`, `fix`, `refactor`, `docs`, `test`, `build`, `ci`,
  `chore`; `scope` matches an `area:` label (`architecture`, `build-forms`,
  `import`, `scan`, `review-workbook`, `ui`, `ci-release`). Add `!` for a
  breaking change.
- **No trailers**: no `Co-authored-by:`, no `Claude-Session:`, no tool
  signature lines.
- Commit only your own paths (`git commit -- <paths>`); a checkout on Windows
  can show every file as changed because of line endings.

## 5. Check before pushing

Code changes: in `app/`, `npm run typecheck && npm test` (and the extra checks
in CLAUDE.md, "Before you finish"). Docs-only changes: render the Markdown
and Mermaid in the GitHub preview and check that relative links resolve.

## 6. Open the PR

- **Title:** the same Conventional title as the commit.
- **Body:** the headings of `.github/pull_request_template.md`, in order, all
  filled in: *What and why* (2 to 5 sentences on why), `Closes #NN`, *Type of
  change* (tick one), *Feature toggle* (keep only the line that applies), *How
  was this tested?*, *Screenshots* (only sample data), *Notes for the
  reviewer*, *Checklist* (tick what is true, leave the rest unticked and say
  why in the notes).
- **No links outside the repository** in the PR, the issue or comments: no
  chat or session links, no "Generated with ..." lines, no attribution
  headers. Links to files, issues and PRs in this repository are fine.
- **Labels:** the same `type:` and `area:` labels as the issue.
- **Assignee:** the person who asked for the change.

Through the API (the web form works just as well):

```bash
gh api repos/{owner}/{repo}/pulls -f title="docs(architecture): ..." \
  -f head=<branch> -f base=<base branch> -F body=@/tmp/pr.md --jq .number
gh api repos/{owner}/{repo}/issues/<pr>/labels -f "labels[]=type: docs" -f "labels[]=area: architecture"
gh api repos/{owner}/{repo}/issues/<pr>/assignees -f "assignees[]=<login>"
```

## 7. Stacked PRs

When a PR must build on another open PR, deliver them as a GitHub stack with
the `ship-pr-stack` skill. Never base a PR on another PR's branch outside a
stack: GitHub closes a PR whose base branch is deleted after a merge, and it
cannot be reopened after a force push.
