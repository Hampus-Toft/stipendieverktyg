# ADR 0006: Retire the Python prototype and drop compatibility with it

- **Status:** Accepted
- **Date:** 2026-12-10
- **Decided by:** Hampus Toft
- **Difficulty:** ●●○○○ 2/5
- **Issue:** #38

> **In plain words:** When a new bridge carries all the traffic, the old one is taken down, and nobody checks the new bridge against the old one's measurements any more. Its drawings go to the archive (git history), in case someone is curious, but the new bridge is now the only standard.

## Context

The app began as a Python prototype: `verktyg/bygg.py` built the forms, `verktyg/importera.py` imported applications, two `.bat` files started them and `LÄS MIG.html` explained them to the committee. The Tauri + TypeScript app in `app/` was ported from it.

When this ADR was written (2026-12-10), both implementations were in the repository, and the app was required to match the prototype exactly:

- Parity tests (`app/test/parity/`) compared the app's forms and review workbook with frozen output from the prototype (`app/test/fixtures/reference/`).
- `CLAUDE.md` said that version codes, field positions and import results must match the prototype, that the layout engine must stay a line-by-line port, and that the template index format is shared with the Python tool.
- `versionHash.ts` reproduced Python's number formatting so that the version codes came out the same.

The aim was that forms built by the prototype would keep their codes. Nobody used the prototype any more, and the project will not go back to it. The compatibility rules made the code harder to read and to change, for no remaining benefit.

## Decision

1. **The prototype is removed from the tree**: `verktyg/`, `bygg_blanketter.bat`, `importera.bat`, `LÄS MIG.html`, and the `.gitignore` lines only it needed. It stays in git history at commit `1ea6255`.
2. **The app does not stay compatible with the prototype.** Nothing has to match its forms, version codes, template index or review workbook any more. Forms built by the prototype are not supported.
3. **Every rule that exists only for that compatibility is dropped**: the parity tests and their reference fixtures, the parity rules in `CLAUDE.md` and `docs/ARCHITECTURE.md`, and the UI smoke test's comparison with the prototype's version codes.
4. **Code that only exists for compatibility is simplified in follow-up PRs** (#64): the Python number formatting in `versionHash.ts`, the `PyNum` bookkeeping in the layout engine, and comments that explain behaviour "as in the Python tool". Changing the version-code calculation changes every code once; forms the app built before that stay readable through their entries in `mallar/index.json`.
5. **The nation's data stays**: `blankettdefinitioner.xlsx`, `blanketter/`, `mallar/` and `exempel/` are not prototype code.

```mermaid
flowchart TD
    P["Python prototype<br/>verktyg/, .bat files, LÄS MIG.html"] -- "removed" --> H["git history, commit 1ea6255"]
    R["Parity tests and reference output"] -- "removed" --> X["no compatibility required"]
    C["Python-compatibility code<br/>versionHash.ts, layoutEngine.ts"] -. "simplified later, #64" .-> A["The app, app/"]
    D["Nation's data<br/>definitions, forms, mallar, samples"] --> A
    classDef gone fill:#ffd7d7,stroke:#b42318,stroke-dasharray: 5 4;
    class P,R gone;
```

## Consequences

- One implementation and one standard: the code a newcomer finds is the code that runs, and it is judged only by its own tests.
- About 1,400 lines of Python and the reference fixtures leave the repository.
- The layout engine and the version code can be changed and cleaned up freely.
- Forms printed or handed out by the prototype will not be recognised by the app.
- Once #64 lands, every form gets a new version code the next time it is built.
