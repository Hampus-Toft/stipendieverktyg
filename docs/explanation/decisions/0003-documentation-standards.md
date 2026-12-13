# ADR 0003: Documentation standards for first-year maintainers

- **Status:** Accepted; the last point of Consequences ("nothing in `main` depends on" the HTML report template) superseded by [ADR 0008](0008-proposal-template-in-skill.md)
- **Date:** 2026-12-10
- **Decided by:** Hampus Toft
- **Difficulty:** ●○○○○ 1/5
- **Issue:** #23
- **Proposal:** HTML report in #14 (*Code documentation standards*)

> **In plain words:** A cookbook has a first lesson ("your first omelette"), recipes ("how to make pancakes"), a table of cooking times and a chapter on why dough rises. You'd never hide the cooking times inside the chemistry chapter. Our docs follow the same split, and they're written so the next student can read them without a teacher.

## Context

The likely next maintainer is a first-year CS student who knows one language, has used Git a little, and has not met TypeScript's types, `async`/`await`, interfaces as contracts or ports and adapters. They will probably be the only developer, so **the documentation is the only colleague they have.**

When this ADR was written (2026-12-10), the code itself was already well documented. Every file in `app/src/` started with a plain-language banner and every export had a TSDoc comment, and `test/documentation.test.ts` enforced both. What was missing was everything around the code: a guided start, short task recipes, a glossary and a clear place for each kind of text. The long documents that existed were read once and never checked, so they went stale.

## Decision

### 1. One format in the repository: Markdown with Mermaid diagrams

Everything committed to the repository is Markdown, which GitHub renders well on a phone and in dark mode. Diagrams are written as [Mermaid](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams) code blocks, which GitHub draws as pictures. Anyone can write and review them as plain text in a PR. Hard topics get a `Difficulty: ●●●○○` line (1 to 5) and an *In plain words* box.

HTML is used only for **proposals**, which are read once to make a decision. A proposal is attached to its issue or PR and never committed to `main`. When it is accepted, the decision becomes an ADR ([ADR 0001](0001-record-architecture-decisions.md)).

### 2. Docs organised by what the reader needs ([Diátaxis](https://diataxis.fr/))

```mermaid
flowchart TD
    Q{"What does the reader need?"}
    Q -- "to learn, step by step" --> T["tutorial/<br/>Your first day"]
    Q -- "to do one task" --> H["how-to/<br/>Add a check, replace a library, release"]
    Q -- "to look up a fact" --> R["reference/<br/>glossary, file formats, ports, API (generated)"]
    Q -- "to understand why" --> E["explanation/<br/>architecture, concepts primer, decisions/"]
```

The target layout is `docs/tutorial/`, `docs/how-to/`, `docs/reference/` and `docs/explanation/` (with `decisions/` inside). `docs/ARCHITECTURE.md`, as it was on 2026-12-10, is to be split into it in small move-only PRs. A newcomer reads in this order:

```mermaid
flowchart TD
    A["1. First-day tutorial"] --> B["2. Concepts primer"]
    B --> C["3. Architecture"]
    C --> D["4. How-to guides, when there is a task"]
    D --> E["5. Reference and hover docs, when a fact is needed"]
```

### 3. Comments inside the code

The banner and TSDoc rules stay exactly as they are. Inside function bodies, which no test can check:

- A comment explains **why**; the code shows **what**.
- Name the **source** of every rule from outside the project (Luhn check digit, PDF specification, eduSign behaviour).
- Put the **unit** in the name of every measured value: `contentBottomPt`, `markerMarginMm`.
- **No TODO without an issue**: `// TODO(#42): …`. **No commented-out code**; Git keeps the history.
- **Warn about traps**: when code looks wrong but is right, say so and link the ADR.
- A function over about 40 lines gets short step comments, or is split up.

### 4. Names

Use whole words (`contentWidth`, not `CW`). Functions are verbs, values are nouns, and booleans are questions (`isSigned`). Use one word per concept everywhere. The language of names is decided in ADR 0004 (English as the source language).

### 5. Tests read like specifications

Test names are sentences about behaviour (`it("reports OGILTIG when the signed content was changed")`). Tests follow *arrange, act, assert*, with one reason to fail. Tests are laid out like the source tree, so a beginner finds the tests for the file they are changing.

### 6. Keeping docs true

A rule that nothing checks is a wish. Each check is added in its own PR:

| Check | Catches |
|---|---|
| `test/documentation.test.ts` (exists) | files without a banner, exports without TSDoc |
| A test that fails on `TODO` without `(#issue)` | forgotten work |
| A test that resolves every relative link in `docs/**/*.md` | moved or renamed docs |
| TypeDoc build in CI with warnings as errors (dev dependency, needs its own ADR) | `{@link}` to renamed code |
| PR template checkbox "docs/ADR updated" | out-of-date guides |

## Consequences

- One format, which anyone can write, and diagrams that live in the same diff as the text.
- Fewer long documents. Decisions are dated ADRs, and the rules that matter most are enforced by tests.
- Follow-up PRs, one topic each: split `ARCHITECTURE.md`, glossary, first-day tutorial, concepts primer, ADRs for the existing decisions in section 10, the TODO and link tests, and spelling out short names in `layoutEngine.ts`.
- The HTML report template (#9, #10) remains useful for proposals, but nothing in `main` depends on it.
