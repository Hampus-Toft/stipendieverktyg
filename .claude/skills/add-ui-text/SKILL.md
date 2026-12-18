---
name: add-ui-text
description: Add, change or remove a text the user sees (window, log, warning, error, workbook column, self-check page) as a translation key in en.json and sv.json. Use whenever code would otherwise contain a user-facing sentence.
---

# Add a text the user sees

Every text a user can see is a translation key. English is the source
language; Swedish appears only in `sv.json`. The rules are in
`CONTRIBUTING.md` (section 5), CLAUDE.md ("Conventions"), ADR 0004 and ADR
0007; `app/test/locales.test.ts` and `app/test/encoding.test.ts` enforce them.
**Read those first**; they win over this skill.

## 1. Build the key

`<procedure>-<window>-<element>-<name>`, four parts, each ASCII letters and
digits in camelCase (`KEY_PATTERN` in `app/src/kernel/i18n/messages.ts`):

| Part | Says | Allowed values |
|---|---|---|
| procedure | which task | `PROCEDURES` in `app/test/locales.test.ts` (e.g. `build`, `import`, `design`, `selfcheck`, `common`) |
| window | where it is shown | `WINDOWS` there (e.g. `main`, `dialog`, `log`, `workbook`, `page`) |
| element | what kind of text | `ELEMENTS` there (e.g. `label`, `button`, `text`, `warning`, `error`, `column`) |
| name | what the text is about | free, camelCase, e.g. `buildForms` |

Example: `build-main-button-buildForms`. Look at the neighbouring keys in
`en.json` and name it the same way. If a new place truly needs a new
procedure, window or element, add it to the list in `locales.test.ts` in the
same PR and say why in the PR notes.

## 2. Write the text, both languages in the same change

1. Add the English text to `app/src/locales/en.json` first.
2. Add the Swedish translation with the same key to `app/src/locales/sv.json`.
3. Keep both files **sorted by key** (JSON has no trailing comma, so a key
   added last also changes the line above it).
4. Both texts use the same `{placeholders}`. Never build a sentence from
   pieces; use one key with placeholders. A placeholder may hold another
   message (`msg(...)`), which is translated first.
5. Plain and friendly, and say what the user should do ("Close the file in
   Excel and try again."). Å, ä and ö are written as themselves.

## 3. Use the key in the code

- **Write the key in full, in quotes**, never built from pieces:
  `locales.test.ts` finds keys as quoted strings and fails on keys that are
  unused or missing.
- **Kernel** code returns `msg("key", { name: value })` and never translates;
  the edges (window, CLI, Excel writer) turn it into text with `translate` or
  `translator`. Errors the user can fix are `new UserError(msg(...))`.
- **HTML**: put the key in a `data-i18n` attribute
  (`<button data-i18n="build-main-button-buildForms"></button>`); the window
  fills it in the chosen language.
- **Removing** a text: delete the key from both files in the same PR as the
  last code that used it.

Identifiers, file names and keys stay ASCII. Data from the user's own files
(definitions workbook words, document keywords, test data) is not UI text and
is written as itself.

## 4. Check

Every text file is UTF-8 without a byte order mark, with LF line endings. A
Windows editor can save another encoding or CRLF, so check what you touched:

```bash
file app/src/locales/*.json            # "UTF-8 text" (or ASCII), never "with CRLF" or "BOM"
cd app && npx vitest run test/locales.test.ts test/encoding.test.ts test/listLayout.test.ts
```

Then run the full checks in CLAUDE.md, "Before you finish". A visible change
needs a screenshot in the PR in both languages, with sample data only.
