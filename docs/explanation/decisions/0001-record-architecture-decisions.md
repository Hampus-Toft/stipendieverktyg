# ADR 0001: Record decisions as ADRs

- **Status:** Accepted
- **Date:** 2026-12-10
- **Decided by:** Hampus Toft
- **Difficulty:** ●○○○○ 1/5
- **Issue:** #21

> **In plain words:** An ADR is a dated entry in a ship's logbook: "Changed course because of the storm." Later captains don't have to guess why the ship took the long way round. Old entries are never erased; a new entry is added after them.

## Context

The project will probably be maintained by one volunteer at a time, often a first-year computer science student, and there may be nobody to ask. Their most common question will be "why is it built like this?".

When this ADR was written (2026-12-10), the reasons for decisions were listed in section 10 of `docs/ARCHITECTURE.md`, without dates, and proposals were written as HTML reports. Both had the same weakness: they were read once and then never checked again, so they quietly went out of date.

## Decision

Every significant decision gets its own **Architecture Decision Record (ADR)**, a short Markdown file in `docs/explanation/decisions/`, using [Michael Nygard's format](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions): *Context, Decision, Consequences*.

```mermaid
flowchart TD
    P["Proposal<br/>(issue, or HTML report attached to the PR)"] --> R{"Accepted?"}
    R -- no --> X["Closed; the issue keeps the reasons"]
    R -- yes --> A["ADR NNNN, dated, status Accepted"]
    A --> C["Code, CONTRIBUTING.md and tests<br/>follow the ADR"]
    A -. "a later decision changes it" .-> S["New ADR MMMM: Supersedes NNNN"]
    S --> O["ADR NNNN: status Superseded by MMMM<br/>(the only edit an old ADR ever gets)"]
```

Rules:

1. **One decision per file**, named `NNNN-short-title.md`, numbered in order. Start from [`template.md`](template.md).
2. **An accepted ADR is never rewritten.** It describes what was true and decided on its date, so its *Context* is written in the past tense with that date ("When this ADR was written (2026-12-10), X worked like this"), never as "today" or "currently". To change a decision, write a new ADR that supersedes it, and change only the old one's status line.
3. **A pull request that changes how the system is built, adds or removes a dependency, or changes a project rule includes an ADR.** The PR template asks for it.
4. **Proposals are not committed to `main`.** A proposal (an issue, or an HTML report attached to the PR) leads to a decision; only the decision is kept, as an ADR.
5. Code comments link to the ADR that explains a surprising choice, for example `// See docs/explanation/decisions/0004-english-source-language.md`.

## Consequences

- A newcomer can read the decisions in order and see why things are as they are, with dates, so they can tell how old the reasoning is.
- An ADR cannot "go stale" in a misleading way: it never claims to describe the present, only what was decided on its date and why.
- The decisions in `docs/ARCHITECTURE.md` section 10 should be moved into ADRs over time, one small PR each.
- It costs a few minutes of writing per decision.
