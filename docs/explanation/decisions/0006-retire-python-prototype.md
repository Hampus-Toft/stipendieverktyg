# ADR 0006: Retire the Python prototype

- **Status:** Accepted
- **Date:** 2026-12-10
- **Decided by:** Hampus Toft
- **Difficulty:** ●○○○○ 1/5
- **Issue:** #38

> **In plain words:** When a bridge is rebuilt, the old one is taken down once the new one carries traffic. Its drawings go to the archive, and the measurements it was built to are still used to check the new bridge. Here, the old bridge is the Python tool, the archive is git history, and the measurements are the frozen reference files in the parity tests.

## Context

The app began as a Python prototype: `verktyg/bygg.py` built the forms, `verktyg/importera.py` imported applications, two `.bat` files started them and `LÄS MIG.html` explained them to the committee. The Tauri + TypeScript app in `app/` was ported from it and was tested to produce identical forms and results.

When this ADR was written (2026-12-10), both implementations were in the repository. `CLAUDE.md` said to keep the prototype "for reference" and never modify it, but nobody used it any more. Two implementations invite drift, and a newcomer cannot tell at a glance which one is the app.

The parity tests (`app/test/parity/`) compare the app with JSON reference output that the prototype produced once. They read frozen files and never run Python. They protect the version codes of forms that have already been published, so old forms can still be read.

## Decision

1. **The prototype is removed from the tree**: `verktyg/`, `bygg_blanketter.bat`, `importera.bat`, `LÄS MIG.html`, and the `.gitignore` lines only it needed.
2. **It stays in git history** at commit `1ea6255`. `git checkout 1ea6255 -- verktyg` brings it back if the references ever have to be remade.
3. **The parity tests and `app/test/fixtures/reference/` stay**, frozen. They are never regenerated from the app.
4. **The nation's data stays**: `blankettdefinitioner.xlsx`, `blanketter/`, `mallar/` and `exempel/` are not prototype code.

```mermaid
flowchart TD
    P["Python prototype<br/>verktyg/, .bat files, LÄS MIG.html"] -- "removed from the tree" --> H["git history, commit 1ea6255"]
    R["Frozen reference output<br/>app/test/fixtures/reference/"] --> T["Parity tests"]
    A["The app, app/"] --> T
    D["Nation's data<br/>definitions, forms, mallar, samples"] --> A
    classDef gone fill:#ffd7d7,stroke:#b42318,stroke-dasharray: 5 4;
    class P gone;
```

## Consequences

- One implementation: the code a newcomer finds is the code that runs.
- About 1,400 lines and a second language (Python) leave the repository.
- Remaking the reference files needs a checkout from history and a Python setup. That should be rare, and only when the definitions or the layout rules change on purpose.
- Whether to keep compatibility with forms built by the prototype at all is a separate decision, not made here.
