# ADR 0005: Dependency security policy

- **Status:** Accepted; when the audit runs (rule 1: "on every push, every pull request and every Monday") superseded by [ADR 0010](0010-audit-on-dependency-change.md)
- **Date:** 2026-12-10
- **Decided by:** Hampus Toft
- **Difficulty:** ●●●○○ 3/5
- **Issue:** #31
- **Proposal:** HTML report in #6 (*Dependency and pipeline security audit*, kept on the `docs/security-audit-report` branch)

> **In plain words:** Think of a food recall list. The shop publishes "batch 12 of brand X is bad", and you check the labels in your fridge against it. An *advisory* is one line on that list, the lock file is the label on every package we use, and an audit tool compares the two. Our rule: every recalled item is either thrown out, or we write down exactly why it is safe to keep.

## Context

On 2026-12-09 the app's dependencies and pipelines were audited: npm packages (`app/package-lock.json`), Rust crates (`app/src-tauri/Cargo.lock`), the GitHub Actions workflows and the legacy Python tool. When this ADR was written (2026-12-10):

- `npm audit` reported 8 advisories (2 high, 6 moderate). All came through ExcelJS 4.4.0, the latest release, which pins old versions of `unzipper`, `uuid` and `glob`. None was reachable from our code.
- ExcelJS's pre-built browser bundle, which Vite ships in the desktop app, contained old crypto polyfills with advisories. `npm audit` cannot see inside a pre-built file, and `overrides` cannot change it.
- `cargo audit` found no vulnerabilities and two "unmaintained" notices.
- zizmor found 12 problems in the workflows, among them actions referenced by movable tags such as `@v4`.
- Nothing ran these audits automatically.

"Not reachable today" is fragile: one new line of code can make an advisory reachable, and an audit that is always red hides the findings that are real.

## Decision

1. **The audit stays green.** CI runs `npm audit --audit-level=low` and `cargo audit` on every push, every pull request and every Monday. Every advisory is either fixed or accepted as described below, whether or not our code can reach it.
2. **One dependency per security PR.** Each PR names the advisory, explains the problem and whether the app could reach it, and describes the fix. This keeps each change small enough to review and to revert.
3. **A vulnerable transitive dependency is fixed with an npm `overrides` entry** when the package that pulls it in has no fixed release. The override is removed when that package catches up.
4. **An advisory may be accepted only if it is written down** in [`docs/reference/accepted-advisories.md`](../../reference/accepted-advisories.md), with the reason, the date and who decided, and, for code that ships, a test that keeps the vulnerable code unreachable. An advisory is never hidden by lowering `--audit-level` for everything.
5. **A dev-only advisory** (a package from `devDependencies` that never ends up in the installers) may be accepted only if all of these hold:
   1. It never ships: `npm audit --omit=dev` doesn't list it, and it isn't inside a bundled file in `dist/`.
   2. It can't harm a developer's machine: install scripts, `npm test`, `npm run build` and `npm run dev` on this repository's own files can't trigger it.
   3. No non-breaking fix exists, and an `overrides` entry has been tried.
6. **Workflows pin every action to a full commit SHA**, with the version as a comment. Jobs get the least token permissions they need, checkouts do not keep the token, and the release workflow uses no build caches.

```mermaid
flowchart TD
    A["Audit reports an advisory"] --> F{"Is a fixed version available?"}
    F -- "yes, direct dependency" --> U["Upgrade it, one PR"]
    F -- "yes, through another package" --> O["npm overrides entry, one PR"]
    F -- no --> S{"Does the code ship?"}
    S -- "yes" --> T{"Can a test keep it unreachable?"}
    T -- yes --> L["Accept: write it in accepted-advisories.md, add the test"]
    T -- no --> R["Replace the package behind its port"]
    S -- "no, dev-only" --> D{"Points 5.1 to 5.3 all hold?"}
    D -- yes --> L
    D -- no --> R
```

## Consequences

- A red audit always means something new, so it gets attention.
- Some fixes take more than one PR (three overrides for ExcelJS), and each needs a short explanation.
- Pinned action SHAs don't update themselves. Turning on Dependabot for GitHub Actions, npm and Cargo is a follow-up.
- ExcelJS stays for now, guarded by a test. Replacing it behind the `ReviewWorkbookStore` port is a follow-up refactoring.
- The work from the audit, one PR each: #32, #33 and #34 (overrides), #35 (ExcelJS guard test), #36 (workflow hardening) and #37 (the audit workflow).
