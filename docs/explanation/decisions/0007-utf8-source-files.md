# ADR 0007: Save every text file as UTF-8 with LF line endings

- **Status:** Accepted
- **Date:** 2026-12-13
- **Decided by:** Hampus Toft
- **Difficulty:** ●●○○○ 2/5
- **Issue:** #44
- **Supersedes:** point 1 of [ADR 0004](0004-english-source-language.md), only the words "and ASCII-only"

> **In plain words:** Instead of banning the letter ö from the post because some sorting machines garble it, every machine is set to read the same alphabet, and a guard at the door returns any letter that arrives garbled. People can write their own names again, and a broken machine is caught at once.

## Context

[ADR 0004](0004-english-source-language.md) made the code English and ASCII-only, because å, ä and ö are a classic source of encoding errors: a tool that saves a file in another encoding silently turns `ä` into `Ã¤`.

When this ADR was written (2026-12-13), the step that made the code ASCII-only (#44, PR #61) was in review. To stay ASCII, it wrote Swedish data as escapes (`"fält"` for `"fält"`) and comments spelled letters out ("a-umlaut"). Hampus found that hard to read and asked whether a friendlier standard encoding would do.

Checked at that time:

- TypeScript, Vite, Node, Git and VS Code all read and write UTF-8 by default.
- The risk is not the letters themselves but a file saved in another encoding, such as Windows-1252 from an old editor or UTF-16 from PowerShell 5's `>`.
- "Extended ASCII" is not one standard but many code pages (Windows-1252, ISO 8859-1, CP437). The tools would read such a file as UTF-8, which is exactly what garbles the letters.
- The repository had no `.gitattributes` or `.editorconfig`, although ADR 0004 listed them as the first step. Checkouts on Windows showed every file as changed only because of CRLF line endings.

## Decision

1. **Every text file is UTF-8, without a byte order mark, with LF line endings.** `.editorconfig` tells editors so. `.gitattributes` makes Git store and check out text with LF on every computer, and marks PDFs, workbooks and images as binary. Git does not convert encodings, so the encoding itself is checked by a test.
2. **`app/test/encoding.test.ts` enforces it.** It fails on a file that is not valid UTF-8, starts with a byte order mark, holds the replacement character U+FFFD, or holds the pattern a Windows-1252 round trip leaves behind (`Ã¤`). It names the file and line.
3. **Letters outside ASCII may be written as themselves** in strings and comments: data matched in the user's own files (`"fält"`, `"Ansökan"`), test data, and text such as an en dash. Escapes are no longer needed.
4. **Unchanged from ADR 0004:** code, comments, identifiers and keys are English; identifiers, file names and translation keys use only ASCII letters and digits; every text the user sees lives in the catalogs, and Swedish UI text appears only in `sv.json`.

```mermaid
flowchart LR
    E["Editor<br/>.editorconfig: UTF-8, LF"] --> G["Git<br/>.gitattributes: LF, binaries"]
    G --> T["npm test<br/>encoding.test.ts"]
    T -->|"not UTF-8, BOM, Ã¤"| F["Fails and names the file"]
    T -->|"clean"| OK["Merge"]
```

## Consequences

- Swedish data in the code reads as Swedish again, and reviewers see what a string really says.
- A wrongly saved file fails the tests instead of shipping garbled text.
- Windows checkouts stop showing line-ending-only changes after one fresh checkout (`git rm --cached -r . && git reset --hard`, with no local changes).
- VS Code needs the "EditorConfig for VS Code" extension to read `.editorconfig`; without it, VS Code's own default (UTF-8, but CRLF on Windows) applies, and Git still stores LF.
- `CLAUDE.md` and `CONTRIBUTING.md` say "UTF-8" instead of "ASCII only" (#44, #45).
