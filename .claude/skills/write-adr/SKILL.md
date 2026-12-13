---
name: write-adr
description: Write an Architecture Decision Record (ADR) in docs/explanation/decisions/ when a decision, a dependency or a project rule is made or changed. Use for "write an ADR", "record this decision", or turning an accepted proposal into an ADR.
---

# Write an ADR

An ADR records one decision, on one date, and why it was made. The rules are in
`docs/explanation/decisions/0001-record-architecture-decisions.md` and the shape is
in `docs/explanation/decisions/template.md`. **Read both before writing.** If they
disagree with this skill, they win; fix this skill in the same PR.

## 1. Check that an ADR is the right thing

Write an ADR when a change alters how the system is built, adds or removes a
dependency, or changes a project rule (ADR 0001, rule 3). A bug fix or a small
refactoring does not need one. One decision per ADR: if the title needs "and",
write two.

## 2. Make sure there is an issue

Every change starts with an issue (CONTRIBUTING.md, section 1). Find the issue
that asks for the decision, or open one with the **Documentation** or
**Improvement** issue form (see the `plan-adr-rollout` skill, steps 3 and 4, for how
to fill a form through the API). Its number goes in the ADR's `Issue:` line.

## 3. Pick the number and file name

```bash
ls docs/explanation/decisions/
```

Take the next free number, four digits: `NNNN-short-title-in-kebab-case.md`.
Check open PRs too (`gh api "repos/{owner}/{repo}/pulls?state=open"`), so two
PRs do not claim the same number.

## 4. Write it from the template

Copy `template.md` and fill in every line of the header:

- **Status:** `Accepted` when the owner has decided (the usual case for a PR),
  `Proposed` while it is still open for discussion.
- **Date:** the day of the decision, `YYYY-MM-DD`.
- **Decided by:** the person who decided, never "Claude".
- **Difficulty:** filled and empty circles plus `N/5`, copied from `template.md`.
  1 = a first-year student follows it on first read, 5 = read with a mentor.
  If one part is much harder, say so in brackets, as ADR 0002 does.
- **Issue:** `#NN`. Add `Proposal:` when an HTML proposal led to it (link the
  issue or PR it is attached to), and `Supersedes:` when it replaces an ADR.

Then the body:

- **In plain words:** one everyday comparison that a person in their first week
  understands (a logbook, a newspaper, a cookbook). No jargon.
- **Context:** past tense, anchored to the date: "When this ADR was written
  (YYYY-MM-DD), X worked like this." Never "today", "currently" or "now". Say
  which constraints mattered.
- **Decision:** active voice, "We will ...". Number the rules when there are
  several. Add a Mermaid `flowchart TD` (top to bottom, so it fits a phone) when
  the decision changes how parts fit together or how work flows. Quote node
  labels (`A["text"]`) and use `<br/>` for line breaks.
- **Consequences:** what gets easier, what gets harder, and the follow-up work.
  When the follow-up is more than one PR, end with "Rollout: see #NN" after
  running the `plan-adr-rollout` skill.

Keep it short: a reader should finish it in five minutes. Write for a
first-year computer science student: short sentences, explain a term the first
time it appears, link to the file or ADR you mean.

## 5. Superseding an old ADR

Never rewrite an accepted ADR. Write the new one with `Supersedes: ADR MMMM`,
and in the old file change **only** the status line to
`Superseded by [ADR NNNN](NNNN-title.md)`.

## 6. Check it

- The file is UTF-8 without a byte order mark, with LF line endings (ADR 0007).
  The file name uses only ASCII letters, digits and hyphens.
- Relative links resolve (`../../../CONTRIBUTING.md` from the decisions folder).
- The Mermaid block renders: paste it into the GitHub PR preview or
  https://mermaid.live and look at it.
- Context has no "today", "currently" or "now":
  `grep -nE "\b(today|currently|now)\b" docs/explanation/decisions/NNNN-*.md`

## 7. Deliver it

Open the PR with the `open-pull-request` skill: one ADR per PR, PR title
`docs(<area>): <summary> (ADR NNNN)`, labels `type: docs` plus the `area:`
labels. The commit body says what was decided and why.
