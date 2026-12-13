# ADR 0010: Run the dependency audit when dependencies change, and weekly

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** Hampus Toft
- **Difficulty:** ●○○○○ 1/5
- **Issue:** #78
- **Supersedes:** the words "on every push, every pull request and every Monday" in rule 1 of [ADR 0005](0005-dependency-security-policy.md). The rest of ADR 0005, including "the audit stays green", is unchanged.

> **In plain words:** You check the food in your fridge against the recall list when you bring new groceries home, and once a week in case the list itself got longer. You do not check it every time you open the fridge door.

## Context

[ADR 0005](0005-dependency-security-policy.md) made the audit run on every push, every pull request and every Monday. When this ADR was written (2026-12-13), the *Dependency audit* workflow therefore ran twice for each push to a pull request branch (once for `push`, once for `pull_request`), with two jobs each time. Each job took about 10 seconds, but GitHub counts every job as at least one whole minute. In the first five days the audit used about 346 counted minutes for about 55 minutes of real work (issue #78).

The audit reads only the lock files (`app/package-lock.json`, `app/src-tauri/Cargo.lock`). Its result can change for only two reasons:

1. a change edits a dependency, or
2. a new advisory is published for a dependency we already have.

A pull request that touches neither file gets the same answer as the last run on the default branch.

## Decision

We will run the audit:

1. **On pull requests and on pushes to the default branch that change a dependency**: `app/package.json`, `app/package-lock.json`, `app/src-tauri/Cargo.toml`, `app/src-tauri/Cargo.lock`, or the audit workflow itself.
2. **Every Monday**, on the default branch, to catch new advisories.
3. **By hand** (*Run workflow* on the Actions tab) whenever someone wants a fresh answer.

Both audits (npm and Cargo) run in one job, and the Cargo audit runs even when the npm audit fails, so one run reports both.

```mermaid
flowchart TD
    C["A pull request or a push to the default branch"] --> Q{"Does it change a dependency<br/>or the audit workflow?"}
    Q -- yes --> A["Run the audit"]
    Q -- no --> N["No audit: the answer<br/>would be the same as last time"]
    W["Every Monday"] --> A
    H["Run by hand"] --> A
```

## Consequences

- The audit costs minutes only when its answer can change. Together with running CI once per change, this cuts the counted Actions minutes by roughly two thirds (issue #78).
- A newly published advisory shows up on the Monday run, or on the next pull request that changes a dependency, not on the next unrelated pull request. That is up to a week later than before for a pull request that touches no dependency, which ADR 0005's goal (a red audit always means something new) tolerates.
- If the audit check is ever made *required* for merging, pull requests that change no dependency would wait for a check that never starts. The path filter then has to move into a step inside the job.
