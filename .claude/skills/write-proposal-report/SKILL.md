---
name: write-proposal-report
description: Write an HTML proposal, plan or presentation for a decision, using the shared report template and the reports.mjs tool (difficulty circles, In plain words boxes, SVG diagrams, light/dark toggle, phone friendly). Use for "write a report/proposal/plan/presentation"; the result is attached to an issue or PR and never merged into main.
---

# Write an HTML proposal report

A proposal is read once, to make a decision. It is HTML so it can hold
diagrams, mock-ups and a light/dark toggle, and it is **never merged into the
main branch** (ADR 0001 rule 4, ADR 0003 section 1). When the owner accepts it,
the decision becomes an ADR (use the `write-adr` skill). Documentation that
stays in the repository is Markdown, not HTML.

## 1. Read the rules

The template and its rules are in `docs/reports/_template/README.md`, and the
tool is `docs/reports/_tools/reports.mjs`. **Read the README first**; it wins
over this skill. If those files are not on the default branch yet, they live on
the branch `docs/report-template-diagrams`:

```bash
git fetch origin docs/report-template-diagrams
git switch -c proposal/<issue>-<short-name> origin/docs/report-template-diagrams
```

## 2. Make sure there is an issue

The proposal answers an issue (CONTRIBUTING.md, section 1). Find it or create it
with the matching issue form, and note its number.

## 3. Scaffold the page with the tool

Never copy the template by hand: the tool fills in the shared CSS and scripts.

```bash
node docs/reports/_tools/reports.mjs new <topic>/<name> --title "Plain title" --lede "One sentence: what the reader gets." --difficulty N
node docs/reports/_tools/reports.mjs new <topic>/<name>-slides --slides --title "Plain title"   # only if it will be presented
```

`<topic>` groups related pages (for example `proposals`, `refactoring`). If the
topic has several pages, add or update `<topic>/index.html` with one `.fcard`
per page.

## 4. Write the content

Fill the sections of the scaffold and delete the ones you do not need.

- **Lead with the conclusion.** The *Summary* says what is proposed, why, and
  what it costs, in a few sentences. Then the details.
- **Difficulty circles** in the header (`.badge.difficulty data-level="N"`,
  set by `--difficulty`): 1 = a first-year student follows it on first read,
  5 = read with a mentor (scale in the README). Add a per-section badge when
  one part is much harder than the rest.
- **"In plain words" box** (`<div class="eli5">`) at the start of every hard
  section, with an everyday comparison.
- **A diagram for every architecture or process change**, as inline SVG with
  the `d-*` classes: `d-core` unchanged, `d-new` added (green), `d-gone`
  removed (red, dashed), plus a `.legend`, a `<title>`, a `<desc>`, and a
  caption that states the takeaway. Draw top to bottom so it fits a phone; a
  wide one gets `class="wide"` and a `.swipe` hint. Mermaid is fine for
  drafting, but paste the rendered SVG
  (`npx @mermaid-js/mermaid-cli -i x.mmd -o x.svg`), never a script that loads
  Mermaid: pages must open offline. Replace Mermaid's fixed colours with the
  `d-*` classes so the diagram follows the theme.
- **Options and a recommendation.** Show the alternatives that were
  considered, with what each costs, and say which one you recommend and why.
- **Plan.** When the proposal needs several PRs, list them in the order they
  would be merged, one topic each, with the feature toggle first if users
  would see unfinished work (CONTRIBUTING.md, section 4).
- **Text:** English, for a first-year computer science student. Short
  sentences; explain a term the first time it appears. UI text inside mock-ups
  is shown as the app shows it.
- **Colours:** use the CSS variables (`var(--ink)`, `var(--card)`, ...) in
  page-only styles, which go in a separate `<style>` without `data-shared`.
  Never edit inside a `data-shared` block.
- **No personal data**: only invented applicants or the samples in
  `app/test/fixtures/exempel`.

## 5. Check it

```bash
node docs/reports/_tools/reports.mjs check   # shared blocks are up to date
```

Then open the page in a browser and check: it works at 375 px width (device
toolbar), the light/dark toggle works and every diagram is readable in both,
there are no requests to the network (works offline), and wide tables are
wrapped in `<div class="scroll">`.

If you changed anything in `_template/`, run `reports.mjs sync` and deliver
that change as its own PR to the template branch, not inside the proposal.

## 6. Deliver it

The proposal must reach the person deciding, without being merged:

1. Commit the page(s) on the `proposal/<issue>-<short-name>` branch and push it.
   Commit message as in the `open-pull-request` skill (`docs(<area>): propose
   ...`, body, `Refs #NN`, no trailers). Use `Refs`, not `Closes`: the issue
   stays open until the decision is made.
2. Comment on the issue with a short summary of the recommendation, the
   difficulty, and the path of the page on that branch
   (`https://github.com/<owner>/<repo>/blob/proposal/<issue>-<short-name>/docs/reports/<topic>/<name>.html`).
   Say that it opens fully when downloaded (GitHub shows HTML as source).
3. If the proposal goes with a code PR, link the same file from that PR's
   *Notes for the reviewer*. Never open a PR that would merge the proposal
   branch into the main branch.
4. When the owner decides: accepted means write the ADR with `write-adr` and,
   for multi-PR work, plan it with `plan-adr-rollout`; rejected means close
   the issue with the reasons. The proposal branch is kept as history.
