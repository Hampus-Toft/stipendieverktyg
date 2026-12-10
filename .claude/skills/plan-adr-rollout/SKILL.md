---
name: plan-adr-rollout
description: Plan how an accepted ADR (or any change too big for one PR) is carried out, as one main issue with a numbered PR plan plus one sub-issue per PR, using the repository's issue forms and labels. Use for "plan the rollout of ADR NNNN", "split this into issues", "create the sub-issues".
---

# Plan an ADR's rollout as a main issue and sub-issues

An ADR says *what* was decided. This skill turns it into work that can be
merged one small PR at a time. The rules come from `CONTRIBUTING.md` (one topic
per PR, feature toggles) and ADR 0002; **read both first**, plus the ADR being
rolled out.

Issue #39 (rolling out ADR 0004) is a worked example of a main issue and its
sub-issues.

## 1. Cut the work into PRs

List every change the ADR's *Decision* and *Consequences* require. Then group
them into PRs:

- **One topic per PR**: no "and" in its title, under about 200 changed lines
  without tests and lock files. A refactoring is never in the same PR as a
  behaviour change.
- **Every PR leaves the main branch releasable** on its own: building, tested,
  and with no half-finished feature visible.
- **Users would see unfinished work?** Then PR 1 adds a feature toggle that is
  off by default, with a test that the app behaves as before when it is off.
  The last two steps are "turn `<toggle>` on by default" and, one release
  later, "remove `<toggle>`" (CONTRIBUTING.md, section 4). If nothing is
  visible until the last PR (as in #39), say so and skip the toggle.
- **Order** the PRs so each needs only the ones before it. Prefer PRs that
  each start from the main branch; stack only when a PR truly needs the
  previous one's code.
- Note anything the ADR mentions that is **not** planned yet, so it is not
  forgotten.

## 2. Show the plan before creating anything

Issues are public. Show the person the plan as a numbered list (title, type,
area, one line each) and the main issue's text, and create the issues only
after they agree.

## 3. Read the issue forms

The forms are in `.github/ISSUE_TEMPLATE/*.yml`. Each issue is written as the
form would write it:

- **Title:** the form's `title:` prefix plus a plain summary, for example
  `[Improvement]: Move the import texts to the catalogs`.
- **Body:** one `### <label>` heading per form field, in the form's order,
  with the answer below it. Required fields are never empty. Dropdown answers
  use one of the form's options; checkboxes are written `- [X] <label>`.
- **Labels:** the form's default `labels:`, plus at least one `area:` label.

Which form to use:

| Issue | Form |
|---|---|
| Main issue | `feature_request.yml` when users get something new, otherwise `improvement.yml` |
| A PR that refactors or restructures | `improvement.yml` |
| A PR that adds visible behaviour or a toggle | `feature_request.yml` |
| A PR that only changes docs | `documentation.yml` |
| A dependency or CI change | `improvement.yml`, labelled `type: dependencies` or `type: chore` |

List the labels that exist before using one, and never invent a label:

```bash
gh api "repos/{owner}/{repo}/labels?per_page=100" --jq ".[].name"
```

Labels: one `type:`, at least one `area:`. Use `status: ready` on sub-issues
that can start now, and `status: blocked` on ones waiting for an earlier step.

## 4. Create the main issue

The main issue says why, and holds the plan:

- The problem: which ADR (link the file in `docs/explanation/decisions/`) and
  how the code differs from it now.
- The proposed solution: how the work is split, and whether a feature toggle
  is needed and why.
- **PR plan:** a numbered list in merge order. Fill in the sub-issue numbers
  after step 5, each as `#NN type(scope): summary`, matching the PR title it
  will get.

```bash
gh api repos/{owner}/{repo}/issues -f title="[Feature]: Roll out ... (ADR NNNN)" \
  -F body=@/tmp/main.md -f "labels[]=type: feature" -f "labels[]=area: ui" --jq ".number,.id"
```

## 5. Create the sub-issues and link them

One sub-issue per PR. Its first answer says `Part of #<main>, step <k> of <n>.`
and the rest describes only that step: what changes, which files, and how we
know nothing broke (which tests).

Link each one to the main issue as a GitHub sub-issue. The API takes the
issue's **id** (a large number), not its `#number`:

```bash
id=$(gh api repos/{owner}/{repo}/issues/<sub-number> --jq .id)
gh api repos/{owner}/{repo}/issues/<main-number>/sub_issues -F sub_issue_id=$id
```

Create and link them in merge order, so the list on the main issue reads in
order. Then edit the main issue's PR plan with the numbers
(`gh api -X PATCH repos/{owner}/{repo}/issues/<main> -F body=@/tmp/main.md`).

## 6. Rules for every issue

- English, plain sentences, for a first-year student.
- **No links outside the repository**: no chat or session links, no
  "Generated with ..." lines. Links to files, ADRs, issues and PRs in this
  repository are fine.
- **No personal data**, not even as an example.
- Add the rollout to the ADR only if the ADR is still in an open PR ("Rollout:
  see #NN" under *Consequences*); an accepted, merged ADR is never edited.

## 7. Afterwards

Each PR is opened with the `open-pull-request` skill, with `Closes #<sub>`.
When the last sub-issue is closed, close the main issue with a one-line
summary of what was delivered.
