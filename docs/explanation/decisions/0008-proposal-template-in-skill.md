# ADR 0008: Keep the proposal template and its tool inside the proposal skill

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** Hampus Toft
- **Difficulty:** ●○○○○ 1/5
- **Issue:** #47
- **Supersedes:** the last point of Consequences in [ADR 0003](0003-documentation-standards.md), that "nothing in `main` depends on" the HTML report template. ADR 0003 section 1, that proposals themselves stay out of `main`, is unchanged.

> **In plain words:** The blank exam paper and the stapler are kept in the classroom cupboard, so every class can use them. The finished exams are still never pinned to the classroom wall; each one goes home with its student.

## Context

ADR 0003 (2026-12-10) decided that the repository holds only Markdown, and that HTML is used only for proposals, which are attached to their issue or PR and never committed to `main`. Its last consequence said the HTML report template (#9, #10) "remains useful for proposals, but nothing in `main` depends on it".

When this ADR was written (2026-12-13), #9 and #10 had been closed without merging, so the template (`report-template.html`, `slides-template.html`, shared CSS and JavaScript) and the `reports.mjs` tool existed only on the branch `docs/report-template-diagrams`. Issue #47 added a Claude Code skill, `write-proposal-report`, so that every proposal is made the same way. With the template on an old branch, writing a proposal meant branching from that old branch, which lacked the current code, or switching branches between reading code and generating pages. A fix to the template also had no normal way to reach `main`.

## Decision

We keep the proposal template and its tool **inside the skill**, in `.claude/skills/write-proposal-report/`:

- `template/` holds the page templates, the shared CSS and JavaScript, and the template's rules (`README.md`).
- `scripts/reports.mjs` creates pages from the template and keeps their shared copies up to date.

What stays the same from ADR 0003: **proposals themselves are never committed to `main`.** The tool writes pages to `proposals/`, which are committed only on a `proposal/<issue>-<short-name>` branch, linked from the issue, and never merged. Accepted decisions still become Markdown ADRs, and all documentation in `docs/` is still Markdown.

```mermaid
flowchart TD
    M["main<br/>.claude/skills/write-proposal-report/<br/>template + tool"] --> B["proposal/NN-name branch<br/>made from current main"]
    B --> P["proposals/topic/page.html<br/>linked from the issue"]
    P --> D{"Accepted?"}
    D -- yes --> A["Markdown ADR merged into main"]
    D -- no --> C["Issue closed with the reasons"]
    P -. "never merged" .-x M
```

## Consequences

- A proposal can be written on a branch made from current `main`, next to the code it is about, without switching to an old branch.
- A fix to the template is an ordinary PR to `main`, and every later proposal gets it, which is the point of the skill.
- `main` now holds a few HTML, CSS and JavaScript files that are tooling, not documentation. They are under `.claude/`, outside `docs/`, so the documentation still has one format.
- The branch `docs/report-template-diagrams` is no longer needed by the skill and is kept only as history.
