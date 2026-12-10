# ADR 0002: Contribution workflow

- **Status:** Accepted
- **Date:** 2026-12-10
- **Decided by:** Hampus Toft
- **Difficulty:** ●●○○○ 2/5 (the feature-toggle part is ●●●○○ 3/5)
- **Issue:** #22
- **Proposal:** HTML report in #14 (*Contribution standards*)

> **In plain words:** `main` is the printed newspaper. You write your article at your own desk (a branch), an editor checks it (CI and review), and only then does it go to print (merge). Nobody scribbles on the printed paper, and a long series is published one short part at a time.

## Context

The project is maintained by one or two volunteers, who may change every year or so. A change made months ago must still be understandable from its issue and its single commit. Reviews have to be quick enough for spare time, and `main` must always be safe to release from.

## Decision

The steps are in [`CONTRIBUTING.md`](../../../CONTRIBUTING.md). The decision behind them:

1. **Every change starts as an issue**, written with an issue form (bug, feature, improvement, documentation). Security problems are reported privately.
2. **Labels** come in three groups: one `type:`, at least one `area:`, and a `status:` until work starts. They are defined only in GitHub, with no copy in the repository.
3. **One topic per pull request**, small enough to review in one sitting (aim for under 200 changed lines, excluding tests and lock files). Tests go in the same PR as the code; refactorings go in their own PR.
4. **PR titles follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)**: `type(scope): summary`. PRs are squash-merged, so the title becomes the one commit on `main`.
5. **Trunk-based development.** Branches come from `main` and live hours to a few days. `main` is protected: changes arrive only through PRs whose CI is green.
6. **A feature that needs several PRs starts with a feature toggle that is off by default.** Every later PR stays behind it, and users see nothing until it is switched on. Each of these steps is its own PR: turning the toggle on, and removing it one release later.

```mermaid
flowchart TD
    I["Issue<br/>form + labels"] --> B["Branch from main<br/>hours to days"]
    B --> P["Pull request<br/>one topic, template filled in"]
    P --> C{"CI green?"}
    C -- no --> P
    C -- yes --> R{"Review OK?"}
    R -- "changes requested" --> P
    R -- yes --> M["Squash merge into main"]
    M --> T["Release: tag v0.x.y on main"]
    D["Direct push to main"] -. "blocked by branch protection" .-x M
```

A feature split into PRs behind a toggle, using Word import as the example:

```mermaid
flowchart TD
    T1["PR 1: add wordImport toggle (off)"] --> T2["PR 2: WordDocumentReader port + contract test"]
    T2 --> T3["PR 3: .docx adapter"]
    T3 --> T4["PR 4: WordTemplateMatcher port (validity)"]
    T4 --> T5["PR 5: map answers to applicant rows"]
    T5 --> T6["PR 6: show Word files in the import summary"]
    T6 --> T7["PR 7: turn wordImport on by default"]
    T7 --> T8["PR 8: remove the toggle"]
    classDef hidden fill:#e8f0fb,stroke:#2d5a8c;
    classDef visible fill:#dff0d8,stroke:#05603a;
    class T1,T2,T3,T4,T5,T6 hidden;
    class T7,T8 visible;
```

PRs 1–6 are merged into `main` and tested, but are hidden behind the toggle. Users only notice the feature at PR 7.

## Consequences

- Each PR can be reviewed and reverted on its own, and `git log --oneline` reads as a list of single changes.
- A feature in progress never blocks a release and never needs a long-lived branch.
- Toggles are temporary. Each one gets an issue and a removal PR, so they don't pile up.
- One-time repository settings by the owner: a ruleset on `main` (PR required, CI `test` check required, linear history, no force pushes), squash merge only, delete branches after merge, and private vulnerability reporting.
- With one maintainer, the required number of approvals is 0, so CI is the gate. Raise it to 1 when a second maintainer joins.
