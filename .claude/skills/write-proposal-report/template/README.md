# Report and slide templates

Every HTML proposal, plan and presentation starts from one of these files, so they look the
same and work on a phone. They live in the `write-proposal-report` skill, so every branch has
them; the pages made from them live only on proposal branches, never on the main branch (ADR 0003, ADR 0008).

| File | Use it for |
|---|---|
| `report-template.html` | Reports, plans, proposals, standards: anything read top to bottom |
| `slides-template.html` | Presenting a report in a meeting (one idea per slide) |
| `template.css` | Shared styles for every page: layout, light and dark theme, explain kit, mock-up kit |
| `slides.css`, `slides.js` | Extra styles and keyboard navigation for slide decks |
| `theme.js` | The light/dark toggle button (follows the device until the reader picks) |

## Tooling: create pages and keep them in sync

```bash
node .claude/skills/write-proposal-report/scripts/reports.mjs new refactoring/12-split-importer --title "Split the importer" --difficulty 3
node .claude/skills/write-proposal-report/scripts/reports.mjs new refactoring/12-split-importer-slides --slides --title "Split the importer"
node .claude/skills/write-proposal-report/scripts/reports.mjs sync    # after editing anything in template/ (also refreshes the templates)
node .claude/skills/write-proposal-report/scripts/reports.mjs check   # fails if a page holds an old copy
node .claude/skills/write-proposal-report/scripts/reports.mjs list    # which pages are on the template, which are not yet
```

Each page is still one self-contained file, so it opens offline, on a phone, or when sent on its own.
The shared code is copied into it between tags that name their source, for example
`<style data-shared="template.css">` and `<script data-shared="theme.js">`. **Never edit inside
those tags in a page.** Edit the file in `template/`, run `sync`, and commit the template change
together with the updated pages. Styles that only one page needs go in a second `<style>` without
`data-shared`. Generators that write pages should emit the empty tags `<style data-shared="template.css"></style>` and
`<script data-shared="theme.js"></script>` and then run `sync`.

## Rules

- **Self-contained.** One HTML file, CSS inline, no external fonts, scripts or images from the web.
  Pictures go next to the page or inline as `data:` URLs. The page must open offline from the repository.
- **Phone first.** Keep the `<meta name="viewport">` tag. Wrap wide tables in `<div class="scroll">`.
  Check the page at 375 px width (browser dev tools, device toolbar) before opening a PR.
- **Plain language.** Write for a first-year CS student: lead with the conclusion, explain terms the
  first time they appear, prefer short sentences.
- **English text.** Mock-ups show the app's texts as the app shows them (Swedish by default, ADR 0004).
- **One shared stylesheet.** Improve `template.css` here first and run `sync`; do not fork it per page.
- **Light and dark.** Every page gets the toggle from `theme.js`. Use the CSS variables (`var(--ink)`,
  `var(--card)`, …) instead of fixed colours so page-only styles work in both themes. Mock-ups
  (`.win`, `.m-paper`, `.m-mail`) always stay light, like the real app.
- **Explain it so a junior developer can follow.** Every page aims at someone who has never seen the
  code. Use the explain kit in the templates:
  - an **"In plain words" box** (`<div class="eli5">`) at the start of every hard section, with an
    everyday comparison;
  - a **diagram for every architecture or process change**, drawn as inline SVG with the `d-*`
    classes (they follow the theme): unchanged parts `d-core`, new parts `d-new` (green), removed parts `d-gone` (red, dashed),
    plus a `.legend` and a caption that states the takeaway. Give the SVG a `<title>` and `<desc>`.
    Mermaid is fine for drafting, but paste the rendered SVG (`npx @mermaid-js/mermaid-cli -i x.mmd -o x.svg`),
    never a `<script>` that loads Mermaid, because pages must open offline. Prefer top-to-bottom
    layouts that fit a phone; a wide diagram gets `class="wide"` and a `.swipe` hint and scrolls sideways;
  - a **difficulty rating** in the header: `<span class="badge difficulty" data-level="N">` with five
    `<i></i>`, shown as filled and empty circles. Set it on every page, and per section when one
    part is much harder than the rest.

## Difficulty scale

| Rating | Meaning |
|---|---|
| ●○○○○ 1 | A first-year student follows it on first read. |
| ●●○○○ 2 | Needs the glossary or one look at the code. |
| ●●●○○ 3 | Needs the architecture (ports and adapters) understood first. |
| ●●●●○ 4 | Touches tricky code (layout arithmetic, PDF internals, signatures); pair with someone. |
| ●●●●● 5 | Expert territory (cryptography, PDF signatures); read with a mentor. |

## Where reports live

Run the tool from the repository root. By default pages go in `proposals/` (choose another
folder with `--dir`):

```
proposals/
  <topic>/index.html   card grid linking the pages of a topic
  <topic>/<page>.html  one page per subject
```

Commit them only on a `proposal/<issue>-<short-name>` branch, which is never merged.
