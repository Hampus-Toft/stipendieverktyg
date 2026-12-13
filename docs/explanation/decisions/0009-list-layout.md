# ADR 0009: Lay out lists so that adding an item changes one line

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** Hampus Toft
- **Difficulty:** ●●○○○ 2/5
- **Issue:** #65
- **Supersedes:** none

> **In plain words:** A shopping list with one item per line, where every line ends the same way. To add milk, you write one new line and never touch the others. Anyone who compares the old list with the new one sees exactly one change.

## Context

When this ADR was written (2026-12-13), lists were laid out in two ways that made changes look bigger than they were.

A list over several lines could end without a comma after its last item:

```ts
const steps = [
  "read",
  "check"
];
```

Adding `"write"` changed two lines: `"check"` got a comma, and the new line was added. The diff showed a line whose content did not change. When one person edited the last item and another added an item below it, both changed the same line, and Git reported a merge conflict.

A list on one line, such as `import { a, b, c, d } from "./x";`, had the same problem in a stronger form: any added, removed or renamed item changed the whole line, and the reviewer had to find the difference inside it.

Checked at that time:

- Almost all TypeScript in `app/` already ended multi-line lists with a comma. One generated file did not (`aruco4x4_50.ts`), and nothing checked it.
- About 140 data lists (arrays, objects, imports and exports, destructuring) had more than three items on one line. About 270 lists had more than three, counting function arguments and parameters too.
- Common tools such as Prettier, typescript-eslint and dprint either need TypeScript's programming interface, which TypeScript 7 (the project's compiler) did not offer yet, or they reformat the whole code base to their own line widths (Prettier: about 59 files, 2,100 lines).
- TypeScript 5's parser was already installed as `typescript5` for `test/documentation.test.ts`. It records where each item starts and whether a list ends with a comma.
- `rustfmt`, the standard Rust formatter, adds the comma by default.
- Plain JSON does not allow a trailing comma. That affected the translation files (`src/locales/en.json`, `sv.json`), `package.json` and the Tauri config files. CSS does not allow one in value or selector lists either. `tsconfig.json` is read as JSON with comments, which allows it.
- Leading commas (`, item` at the start of each line) were considered. They are valid in JSON and CSS too, but no formatter or linter for TypeScript or Rust enforces them.
- Moving the translations to JSON5 or TypeScript files was considered and rejected: the translations stay in plain JSON, which any editor and translation tool understands.

## Decision

1. **Every list written over several lines ends with a comma after its last item.** This covers arrays, objects, function parameters and arguments, imports and exports, generics, tuples, enums and destructuring. A list on one line needs no comma. The only exception is a list that ends with a rest item (`...args`), because TypeScript forbids a comma there, and nothing can be added after it anyway.
2. **Members of interfaces and type literals written over several lines each end with `;`**, the last one included, for the same reason.
3. **A data list with more than three items is written one item per line.** Data lists are arrays, objects, import and export lists, and destructuring: the lists that grow. Function arguments, parameters and generics may stay on one line, because they change together with the function's signature, and splitting every call would make the code much longer to read.
4. **In a data list over several lines, every item starts on its own line**, including the first: `[{` on one line is written as `[` and `{` on two lines, so a second item can be added without touching the first.
5. **`app/test/listLayout.test.ts` enforces rules 1 to 4** for the code in `src`, `test` and `scripts`, the Vite and Vitest config files and `tsconfig.json`, and rule 1 for the arrays in `src-tauri/Cargo.toml`. It names the file and line of each problem. It runs with `npm test`, so no new dependency is needed.
6. **CI runs `cargo fmt --check`** on the Rust code in `src-tauri/`.
7. **Translation keys stay in sorted order**, checked by `app/test/locales.test.ts`. JSON allows no trailing comma, but with sorted keys a new key usually lands between two others and adds one line. Texts of the same procedure and window also stay together.
8. **Files that cannot follow rule 1 are not checked:** other JSON files (`package.json`, Tauri config, generated files such as `package-lock.json` and `mallar/index.json`) and CSS.

```mermaid
flowchart TD
    A["A list in a file"] --> T{"Which file?"}
    T -- "TypeScript, JavaScript,<br/>tsconfig.json" --> C["Comma after the last item;<br/>data lists over 3 items: one per line<br/>(listLayout.test.ts)"]
    T -- "Cargo.toml" --> K["Comma after the last item<br/>(listLayout.test.ts)"]
    T -- "Rust" --> R["cargo fmt --check in CI"]
    T -- "Translation JSON" --> S["Keys in sorted order<br/>(locales.test.ts)"]
    T -- "Other JSON, CSS" --> N["Not checked: the format<br/>allows no trailing comma"]
```

## Consequences

- Adding an item to a list changes one line, so diffs are smaller and the end of a list no longer causes merge conflicts.
- Switching to the rule reformatted about 1,200 lines in one change, done by a script. `git blame` shows that change on those lines. `git blame --ignore-rev <commit>` skips it.
- A list that grows from three to four items is split once, which changes more lines that one time.
- Some files get longer, for example column lists and small number tables.
- A problem fails `npm test` with the file and line, and there is no automatic fix. The fix is to type the comma or split the list.
- A translation key that sorts last still changes the line above it. A new key goes in its sorted place, not at the end of the file.
- Markdown has the same problem with long paragraphs. One sentence per line would solve it, but that is a separate decision.
- When TypeScript 7 offers a programming interface, this test and `test/documentation.test.ts` can move from `typescript5` to it.
