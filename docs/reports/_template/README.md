# Report and slide templates

Every plan, report and presentation in `docs/reports/` starts from one of these files,
so they look the same and work on a phone.

| File | Use it for |
|---|---|
| `report-template.html` | Reports, plans, proposals, standards: anything read top to bottom |
| `slides-template.html` | Presenting a report in a meeting (one idea per slide) |

## Rules

- **Self-contained.** One HTML file, CSS inline, no external fonts, scripts or images from the web.
  Pictures go next to the page or inline as `data:` URLs. The page must open offline from the repository.
- **Phone first.** Keep the `<meta name="viewport">` tag. Wrap wide tables in `<div class="scroll">`.
  Check the page at 375 px width (browser dev tools, device toolbar) before opening a PR.
- **Plain language.** Write for a first-year CS student: lead with the conclusion, explain terms the
  first time they appear, prefer short sentences.
- **English text; Swedish only inside mock-ups**, because every user-facing text in the app is Swedish.
- **One shared stylesheet.** The `<style>` block is the same in every page. Improve it here first, then
  copy it to pages that should follow; do not fork it per page.

## Where reports live

```
docs/reports/
  _template/        these templates
  <topic>/index.html   card grid linking the pages of a topic
  <topic>/<page>.html  one page per subject
```
