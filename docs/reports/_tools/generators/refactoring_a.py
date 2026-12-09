from common import code, compare, page

import os
OUT = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", "..", "refactoring"))
CR = '<a href="index.html">Refactoring reports</a> / '
P = "../principles/"

def link(p, t): return f'<a href="{P}{p}">{t}</a>'

R = []

# ---------------------------------------------------------------- R01
R.append(dict(
file="01-retire-python-parity.html",
title="R01 · Retire the Python parity constraint",
short="Delete the Python prototype, the PyNum number-kind tracking, the reportlab-identical wrapping rules and the parity tests. Give the version code a simple, documented definition of its own.",
lead="The single biggest source of accidental complexity in the code base is the promise that every form and every import result must be byte-for-byte identical to the old Python tool. Without backwards compatibility, that promise can go.",
meta=[("Impact","high"),("Effort","medium"),("Risk","medium – changes every version code once")],
body=f"""
<div class="callout note"><p><strong>In short:</strong> delete <code>verktyg/</code> and the parity tests, replace <code>PyNum</code>, <code>pyDumps</code> and <code>pyRound2</code> with one plain function that hashes a canonical JSON description of the fields, and bump the template-index format to a new version. Roughly 200 lines of code and two large test fixtures disappear, and the layout engine becomes free to be restructured (see <a href="02-layout-engine-row-renderers.html">R02</a>).</p></div>

<h2>Where we are today</h2>
<p>The app was ported from a Python prototype, and <code>CLAUDE.md</code> lists "version codes and field positions must match the Python prototype" as an invariant. To keep it, the code carries three kinds of compatibility machinery:</p>
<table>
<tr><th>Machinery</th><th>Where</th><th>Why it exists</th></tr>
<tr><td><code>PyNum</code>, <code>pyInt</code>, <code>pyFloat</code>, <code>pyAdd</code>, <code>pyMin</code>, <code>pyMax</code></td><td><code>kernel/build/versionHash.ts</code>, used 36 times in <code>layoutEngine.ts</code></td><td>Python wrote <code>50</code> for an int and <code>50.0</code> for a float. The hash input therefore depends on which coordinates Python happened to hold as integers.</td></tr>
<tr><td><code>pyRound2</code>, <code>pyDumps</code>, <code>pyString</code></td><td><code>versionHash.ts</code></td><td>Re-implement Python's banker's rounding and <code>json.dumps</code> escaping.</td></tr>
<tr><td><code>lwInt</code> flag and comment "Python: default 150 is an int"</td><td><code>layoutEngine.ts:140,169,349</code></td><td>The label width's number kind leaks into field positions.</td></tr>
<tr><td>"line-by-line port, do not clean up its arithmetic"</td><td><code>layoutEngine.ts</code> banner, <code>CLAUDE.md</code></td><td>Any reordering of floating-point operations might move a field by 0.01 pt and change a hash.</td></tr>
<tr><td>Parity tests and reference fixtures</td><td><code>test/parity/*.ts</code>, <code>test/fixtures/reference/python-*.json|xlsx</code></td><td>Compare output with what the Python tool produced.</td></tr>
<tr><td>The prototype itself</td><td><code>verktyg/</code>, <code>*.bat</code>, <code>LÄS MIG.html</code>, <code>blanketter/</code>, <code>mallar/</code>, <code>exempel/</code></td><td>Kept "for reference" and to regenerate the fixtures.</td></tr>
</table>

<h2>Why it hurts</h2>
<ul>
<li><strong>It freezes the most complex file.</strong> <code>layoutEngine.ts</code> is 672 lines and the instructions say not to tidy it. That is exactly the file a new maintainer will have to change when the committee asks for a new row type.</li>
<li><strong>It is knowledge nobody needs.</strong> A first-year student reading <code>{{ v: M + this.lw, int: this.lwInt }}</code> has to learn how CPython prints floats to understand a form layout. That is accidental complexity in Fred Brooks' sense: it comes from history, not from the problem.</li>
<li><strong>It protects nothing any more.</strong> The owner has said the app is a new system with the same goals. Forms produced by the prototype are not in circulation that must stay readable by this app (if any are, see "Risks" below).</li>
</ul>

<h2>Proposal</h2>
<h3>1. A version code with its own, simple definition</h3>
<p>The purpose of the version code is unchanged: a short fingerprint that changes whenever any field moves. Define it as "the first 8 hex characters of SHA-256 over a canonical JSON description of the fields, rounded to 0.01 pt". Use plain <code>JSON.stringify</code> on numbers rounded with one helper.</p>
{compare('''
// layoutEngine.ts (today)
x = typ === "kryss" ? pyInt(M) : { v: M + this.lw, int: this.lwInt };
...
w = pyMax(pyInt(24), pyMin(w, pyFloat(avail - unitW)));
this.textbox(key, x, boxY, w, BOX_H, tip, ...);

// versionHash.ts (today): 120 lines that imitate Python
const data = pyDumps([formId, lang,
  fields.map((f) => [f.name, f.page, f.rect, f.value ?? null])]);
return (await hasher.sha1Hex(data)).slice(0, 6);''','''
// layoutEngine (proposed): plain numbers everywhere
const x = row.type === "checkbox" ? MARGIN : MARGIN + labelWidth;
...
const width = clamp(desired, 24, available - unitWidth);
this.textbox(key, x, boxY, width, BOX_H, tip, ...);

// versionCode.ts (proposed): ~15 lines
export const VERSION_CODE_SCHEME = 2;
export async function versionCode(h: Hasher, form: string,
    lang: Lang, fields: FieldPlacement[]): Promise<string> {
  const canonical = JSON.stringify({
    scheme: VERSION_CODE_SCHEME, form, lang,
    fields: fields.map(({ name, page, rect, value }) =>
      [name, page, rect.map(round2), value ?? null]),
  });
  return (await h.sha256Hex(canonical)).slice(0, 8);
}''')}
<p>Including a <code>scheme</code> number in the hashed data means a future change of definition can never silently collide with an old code. Eight characters instead of six makes accidental collisions between versions practically impossible (16<sup>8</sup> ≈ 4 billion) at no cost; the footer and QR payload simply carry two more characters.</p>

<h3>2. Template index format v2</h3>
<p>The index format no longer needs to be readable by Python, so give it a version field and English keys (see <a href="04-one-domain-language.html">R04</a>):</p>
{code('''{
  "formatVersion": 2,
  "templates": {
    "application-sv-3f9c01ab": {
      "formId": "application", "lang": "sv", "versionCode": "3f9c01ab",
      "title": "Stipendieansökan", "witnesses": 2, "certifiers": 0,
      "requiredAttachments": ["transcript"], "builtAt": "2026-12-09T21:00:00Z",
      "fields": [ ... ], "choiceLabels": { ... }, "scanMarks": { ... }
    }
  }
}''', "json")}
<p>Reading an index without <code>formatVersion</code> gives a clear Swedish message ("Mappen mallar skapades av en äldre version. Bygg blanketterna igen.") instead of a crash.</p>

<h3>3. Replace parity tests with tests this app owns</h3>
<ul>
<li><strong>Golden-file tests</strong> (also called snapshot tests): build the sample workbook and compare the produced template index with a checked-in <code>expected-index.json</code>. When a change moves fields on purpose, the developer regenerates the file with one command and the diff shows up in review.</li>
<li><strong>Property tests</strong> for the layout: no two fields overlap, every field is inside the content area, every page's content stays above the footer. These state the real requirements instead of "same as Python".</li>
<li>Keep the import end-to-end tests, but generate their sample PDFs with this app (a small script under <code>scripts/</code>), so no fixture depends on a tool that is gone.</li>
</ul>

<h2>Plan as small pull requests</h2>
<ol class="prs">
<li><strong>Add golden-file and layout-property tests</strong> next to the parity tests. Nothing else changes; both suites are green. This is the safety net for everything after.</li>
<li><strong>Introduce <code>versionCode()</code> and index v2 behind a toggle</strong> (<code>features.versionCodeV2</code>, off by default). With the toggle off, behaviour is identical. Contract: the new reader accepts both formats while the toggle exists.</li>
<li><strong>Turn the toggle on, delete the parity tests and the Python reference fixtures.</strong> Regenerate golden files. Release note: "Bygg blanketterna igen efter uppdateringen".</li>
<li><strong>Remove <code>PyNum</code> and friends</strong> from the layout engine (mechanical: replace <code>pyInt(x)</code>/<code>pyFloat(x)</code> by <code>x</code>, <code>pyMin</code> by <code>Math.min</code>). Remove the toggle and the v1 reader.</li>
<li><strong>Delete the prototype</strong> (<code>verktyg/</code>, <code>*.bat</code>, <code>LÄS MIG.html</code>, root <code>blanketter/</code>, <code>mallar/</code>, <code>exempel/</code>, root <code>blankettdefinitioner.xlsx</code>). It stays in git history; mention the last commit that had it in <code>docs/ARCHITECTURE.md</code>. Covered in more detail in <a href="11-repository-and-test-cleanup.html">R11</a>.</li>
</ol>

<h2>Risks and how to handle them</h2>
<div class="callout warn"><p><strong>Forms already handed out.</strong> If PDFs built by the prototype or the current app are already on the nation's website or in applicants' hands, a new version code means those forms can no longer be read after the switch. Before PR 3, check with the committee. If there are live forms, keep the v1 index reader (read-only, about 40 lines) for one term and delete it afterwards. Building new forms never needs the old scheme.</p></div>
<p><strong>Wrapping rules.</strong> <code>wrap.ts</code> copies reportlab's <code>simpleSplit</code>. It is a fine greedy algorithm and can stay; it just stops being a compatibility promise, so it may later learn hyphenation or better handling of long words.</p>

<h2>How to verify</h2>
<ul><li><code>npm test</code> green, with the new golden and property tests.</li>
<li>Build the sample project, fill in a form in a PDF reader, sign it in eduSign's test environment (or use an existing signed fixture rebuilt with the new code) and import it.</li>
<li>Paper path: print, photograph, import (the <code>scan.e2e</code> test already does this automatically).</li></ul>

<h2>Principles involved</h2>
<p>{link("kiss.html","KISS")} (remove complexity that the problem does not need), {link("yagni.html","YAGNI")} (compatibility with a tool nobody runs), {link("simple-design.html","Simple design")} (rule 4: fewest elements).</p>
""",
srcs=[("Fred Brooks, No Silver Bullet (essential vs. accidental complexity) – Wikipedia","https://en.wikipedia.org/wiki/No_Silver_Bullet"),
      ("Martin Fowler – Yagni","https://www.martinfowler.com/bliki/Yagni.html")]))

# ---------------------------------------------------------------- R02
R.append(dict(
file="02-layout-engine-row-renderers.html",
title="R02 · Split the layout engine into row renderers",
short="Turn the 672-line FormLayout class into a small page-flow core plus one renderer per row type, registered in a table. Adding a row type becomes adding one file.",
lead="FormLayout is the heart of form building, and today it is one class that knows every row type, the page cursor, the footer, scan marks, field recording and Python number kinds.",
meta=[("Impact","high"),("Effort","medium"),("Risk","low – covered by golden tests")],
body=f"""
<div class="callout note"><p><strong>In short:</strong> separate <em>how a page fills up</em> (cursor, page breaks, side-by-side rows, footer) from <em>what each row type draws</em>. Each row type gets a small module exporting a <code>RowRenderer</code>. A registry maps the type name to its renderer, and the same registry drives validation, so the list of known types exists in exactly one place.</p></div>

<h2>Where we are today</h2>
<ul>
<li><code>kernel/build/layoutEngine.ts</code> (672 lines) holds 16 private fields of mutable state and around 25 methods.</li>
<li><code>build()</code> (line 626) dispatches on <code>typ</code> with a 20-branch <code>if / else if</code> chain. <code>rowElement</code> (line 321) has a second chain for <code>kryss</code>, <code>val</code> and text fields, nearly 100 lines long.</li>
<li>The list of row types lives in <code>validate.ts</code> (<code>TYPES</code>, <code>ROW_TYPES</code>, <code>FIELD_TYPES</code>) <em>and</em> implicitly in the layout's <code>if</code> chain <em>and</em> in the field names the validator predicts (<code>validate.ts</code> lines 96–104 re-derive the names the layout will create). Three places must agree.</li>
<li>Helper names are very short: <code>t</code>, <code>g</code>, <code>txt</code>, <code>M</code>, <code>CW</code>, <code>lw</code>. They save typing but cost reading.</li>
<li>The non-null assertions <code>this.row!.x</code> (lines 415–416) depend on an ordering that only the reader of the whole method can verify.</li>
</ul>

<h2>Proposal</h2>
<div class="flow">
  <div class="box core"><b>PageFlow</b>cursor y, new page, keep-together, side-by-side rows, footer, scan marks</div>
  <div class="arrow">⇄</div>
  <div class="box"><b>RowRenderer</b> (interface)<br>measure, draw, fieldNames</div>
  <div class="arrow">←</div>
  <div class="box"><b>rows/textField.ts</b><br><b>rows/checkbox.ts</b><br><b>rows/choice.ts</b><br><b>rows/table.ts</b><br><b>rows/witnesses.ts</b> …</div>
</div>
{code('''// kernel/build/rows/RowRenderer.ts
export interface RowContext {
  flow: PageFlow;               // where we are on the page
  text: Texts;                  // translated texts, placeholders filled
  fields: FieldRecorder;        // records placements for the template index
  measure: TextMetrics;
}

export interface RowRenderer<R extends RowDef = RowDef> {
  /** Field names this row creates; used by validation (no second copy of the rule). */
  fieldNames(row: R, defs: Definitions): string[];
  /** Draws the row at the flow's cursor and records its fields. */
  draw(row: R, ctx: RowContext): void;
  /** True for rows that can sit on the same line as the previous one. */
  inline?: boolean;
}''')}
{code('''// kernel/build/rows/index.ts – the only list of row types
export const ROW_RENDERERS = {
  text: textFieldRow, digits: digitsRow, date: dateRow, amount: amountRow,
  checkbox: checkboxRow, choice: choiceRow, multiline: multilineRow,
  checklist: checklistRow, scholarshipList: scholarshipListRow,
  table: tableRow, columnHeadings: columnHeadingsRow,
  heading: headingRow, paragraph: paragraphRow, spacer: spacerRow, pageBreak: pageBreakRow,
  signature: signatureRow, witnesses: witnessesRow,
} satisfies Record<RowType, RowRenderer<any>>;''')}
<p>The <code>satisfies Record&lt;RowType, …&gt;</code> line makes the TypeScript compiler refuse to build if someone adds a row type to the <code>RowType</code> union without a renderer, or the other way round. That is an exhaustiveness check that today only a human reviewer performs.</p>

<h3>The driver becomes tiny</h3>
{compare('''build(): LayoutResult {
  this.title();
  rows.forEach((r, i) => {
    ...
    if (ROW_TYPES.has(typ)) this.rowElement(r, same, last);
    else if (typ === "rubrik") this.heading(r);
    else if (typ === "text") this.paragraph(this.txt(r));
    else if (typ === "fet text") this.paragraph(this.txt(r), 9, "bold");
    ... 15 more branches ...
    else if (typ === "sidbrytning") this.newPage();
  });''','''export function layoutForm(form: FormDef, lang: Lang,
    deps: LayoutDeps): LayoutResult {
  const ctx = createContext(form, lang, deps);
  drawTitle(ctx);
  for (const row of form.rows) {
    ROW_RENDERERS[row.type].draw(row as never, ctx);
  }
  ctx.flow.finish();
  return ctx.result();
}''')}

<h3>Validation reuses the same table</h3>
{compare('''// validate.ts – re-derives what the layout will name
if (ROW_TYPES.has(typ) || typ === "flerrad") add(key, r);
else if (typ === "krysslista") subs.forEach((s) => add(`${key}_${s}`, r));
else if (typ === "stipendielista") stip.forEach(...);
else if (typ === "tabell") { ... }''','''// validate.ts
for (const row of form.rows) {
  for (const name of ROW_RENDERERS[row.type].fieldNames(row, defs)) {
    if (seen.has(name)) problems.push(duplicateKey(row, name));
    seen.add(name);
  }
}''')}

<h3>PageFlow owns the cursor</h3>
<p>All mutable layout state (current page, <code>y</code>, the open side-by-side row) moves into one small class with intention-revealing methods: <code>flow.reserve(height)</code> instead of <code>ensure</code>, <code>flow.startInlineRow()</code> / <code>flow.endInlineRow()</code> instead of the nullable <code>row</code> field, <code>flow.moveDown(points)</code> instead of <code>this.y -= …</code>. Each method is small enough to unit-test with fake metrics.</p>

<h3>Name the magic numbers</h3>
<p>Numbers such as <code>11.5</code>, <code>10.5</code>, <code>4.5</code>, <code>2.5</code>, <code>15</code>, <code>14</code> appear dozens of times. Collect them in one <code>layoutStyle.ts</code> with names (<code>LABEL_BASELINE_OFFSET</code>, <code>LINE_HEIGHT</code>, <code>TICK_BOX_SIZE</code>, …). Once parity is retired (<a href="01-retire-python-parity.html">R01</a>) this is a safe change, and it is the natural place for a future "compact / large-print" style option.</p>

<h2>Plan as small pull requests</h2>
<ol class="prs">
<li><strong>Extract <code>PageFlow</code></strong> from <code>FormLayout</code> without changing behaviour. Golden tests stay green.</li>
<li><strong>Introduce <code>RowRenderer</code> and the registry</strong>, and move the simplest rows first (heading, paragraph, spacer, page break).</li>
<li><strong>Move field rows</strong> (text, digits, date, amount, checkbox, choice). Split the 100-line <code>rowElement</code> along the way.</li>
<li><strong>Move block rows</strong> (multiline, checklist, scholarship list, table, column headings, signature, witnesses).</li>
<li><strong>Make validation use <code>fieldNames()</code></strong> and delete the duplicated naming rules.</li>
<li><strong>Name the layout constants.</strong></li>
</ol>
<p>None of these change behaviour, so no feature toggle is needed; the golden-file tests from R01 PR 1 are the safety net. If R01 has not landed yet, the parity test plays the same role, but then <code>PyNum</code> has to be threaded through every renderer, which is a good reason to do R01 first.</p>

<h2>Trade-offs</h2>
<p>More files (about 15 small ones instead of one large). That is the intended trade: each file is readable on one screen, and a newcomer looking for "how is a table drawn?" opens <code>rows/table.ts</code>. A table-driven dispatch is also easier to follow than a class hierarchy, so no inheritance is introduced.</p>

<h2>Principles involved</h2>
<p>{link("single-responsibility.html","SRP")}, {link("open-closed.html","Open/closed")}, {link("separation-of-concerns.html","Separation of concerns")}, {link("dry.html","DRY")} (one list of row types).</p>
""",
srcs=[("Refactoring.guru – Replace Conditional with Polymorphism","https://refactoring.guru/replace-conditional-with-polymorphism"),
      ("TypeScript Handbook – Narrowing and exhaustiveness checking","https://www.typescriptlang.org/docs/handbook/2/narrowing.html")]))

# ---------------------------------------------------------------- R03
R.append(dict(
file="03-typed-form-definitions.html",
title="R03 · Parse the definitions workbook into typed data",
short="Replace Row = Record<string,string> with a typed RowDef union produced by one parser that also collects every error. Layout code then never re-parses cells or handles missing values.",
lead="Every part of form building today reads raw spreadsheet cells by Swedish column name, converts them to numbers on the spot, and hopes validation already caught bad values.",
meta=[("Impact","high"),("Effort","medium"),("Risk","low")],
body=f"""
<div class="callout note"><p><strong>In short:</strong> apply "parse, don't validate". One function turns the workbook into well-typed definitions <em>or</em> a list of every problem. Everything after it works with data that is already known to be correct.</p></div>

<h2>Where we are today</h2>
<ul>
<li><code>definitions.ts</code> defines <code>type Row = Record&lt;string, string&gt;</code>: a bag of cell texts keyed by lower-cased Swedish column headings, plus a fake column <code>_rad</code> for the row number.</li>
<li><code>validate.ts</code> checks the rows and returns error strings, but its result does not change the type. It also <em>mutates</em> its input (<code>r.typ = typ</code>, line 64), and the layout engine silently relies on that.</li>
<li>The layout engine parses the same cells again: <code>num(r.max_tecken, 0, where)</code>, <code>split(r.delnycklar)</code>, <code>split(r.bredd).map(...)</code>, <code>Math.trunc(num(r.rader, 3, ...))</code>. Each call site picks its own default (<code>rader</code> defaults to 3 in one place, to 10 for <code>mellanrum</code>).</li>
<li><code>validate.ts</code> has a <code>safeInt</code> helper that swallows parse errors "because they are reported elsewhere".</li>
</ul>

<h2>Proposal</h2>
<h3>1. A discriminated union of row definitions</h3>
{code('''// kernel/definitions/model.ts
interface RowBase { sheetRow: number; label: Localized; help?: Localized }
export type RowDef =
  | RowBase & { type: "text";    key: FieldKey; widthPercent?: number; maxLength?: number; sameLine: boolean }
  | RowBase & { type: "digits";  key: FieldKey; boxes: number; sameLine: boolean }
  | RowBase & { type: "date";    key: FieldKey; sameLine: boolean }
  | RowBase & { type: "amount";  key: FieldKey; sameLine: boolean }
  | RowBase & { type: "checkbox";key: FieldKey; sameLine: boolean }
  | RowBase & { type: "choice";  key: FieldKey; options: Option[]; sameLine: boolean }
  | RowBase & { type: "multiline"; key: FieldKey; lines: number }
  | RowBase & { type: "checklist"; key: FieldKey; options: Option[]; columns: number }
  | RowBase & { type: "table"; key: FieldKey; columns: TableColumn[]; rows: number }
  | RowBase & { type: "heading" } | RowBase & { type: "paragraph"; style: "normal" | "bold" | "small" }
  | RowBase & { type: "spacer"; points: number } | RowBase & { type: "pageBreak" }
  | RowBase & { type: "signature" } | RowBase & { type: "witnesses" }
  | RowBase & { type: "scholarshipList"; columns: number } | RowBase & { type: "columnHeadings"; headings: Localized[]; widths: number[] };

export interface Localized { sv: string; en?: string }   // English optional, falls back with a warning
export interface Option { key: FieldKey; label: Localized }
export type FieldKey = string & { readonly __brand: "FieldKey" };  // only the parser can create one''')}
<p>A <code>FieldKey</code> is a "branded" string: the parser is the only place that checks <code>/^[a-z0-9_]+$/</code> and casts, so any function that takes a <code>FieldKey</code> knows the check has happened.</p>

<h3>2. One parser that returns data or every problem</h3>
{code('''export type Parsed<T> = { ok: true; value: T; notes: Note[] } | { ok: false; problems: Problem[] };

export function parseDefinitions(sheets: SheetData[]): Parsed<Definitions> {
  const problems: Problem[] = [];
  const reader = new SheetReader(problems);           // knows Swedish headings → English fields
  const forms = reader.formsSheet(sheets).map((meta) => reader.form(meta, sheets));
  ...
  return problems.length ? { ok: false, problems } : { ok: true, value: { forms, shared, scholarships }, notes };
}''')}
{compare('''// layoutEngine.ts, rowElement
let maxlen = Math.trunc(num(r.max_tecken, 0, where)) || undefined;
let w: PyNum;
if (typ === "siffror") w = pyFloat((maxlen ?? 0) * 13.5);
else if (typ === "datum") { w = pyInt(72); maxlen = 10; }
else if (typ === "belopp") w = pyInt(100);
else if (r.bredd) w = pyFloat((num(r.bredd, undefined, where) / 100) * (CW - this.lw));''','''// rows/digits.ts
draw(row: DigitsRow, ctx) {
  const width = row.boxes * DIGIT_BOX_WIDTH;
  ctx.fields.textbox(row.key, { width, maxLength: row.boxes, comb: true });
}
// rows/text.ts
draw(row: TextRow, ctx) {
  const width = row.widthPercent
    ? (row.widthPercent / 100) * ctx.flow.fieldArea
    : ctx.flow.remainingWidth;
  ...''')}

<h3>3. Swedish column names stay at the edge</h3>
<p>The workbook is edited by the nation, so its column headings (<code>typ</code>, <code>nyckel</code>, <code>svenska</code>, <code>val_svenska</code>, …) and type names (<code>fält</code>, <code>kryss</code>, <code>flerrad</code>) stay Swedish. Only <code>SheetReader</code> knows them, through one mapping table:</p>
{code('''const ROW_TYPE_NAMES: Record<string, RowType> = {
  "fält": "text", "siffror": "digits", "datum": "date", "belopp": "amount",
  "kryss": "checkbox", "val": "choice", "flerrad": "multiline", "krysslista": "checklist",
  "stipendielista": "scholarshipList", "tabell": "table", "kolumnrubriker": "columnHeadings",
  "rubrik": "heading", "text": "paragraph", "fet text": "paragraph", "liten text": "paragraph",
  "mellanrum": "spacer", "sidbrytning": "pageBreak", "signatur": "signature", "vittnen": "witnesses",
};''')}
<p>That table also becomes the natural place to accept English synonyms later if the nation wants an English workbook.</p>

<h2>What gets better</h2>
<ul>
<li>Defaults are decided once (in the parser) and documented once.</li>
<li>No input mutation; <code>validateForm</code> disappears into the parser.</li>
<li>The layout code cannot be called with unvalidated data, because the types make it impossible.</li>
<li>Errors keep their sheet and row number as structured data (<code>{{ sheet, row, column, code }}</code>), which the UI could later use to say "open the workbook at row 14" (see <a href="07-structured-warnings.html">R07</a>).</li>
</ul>

<h2>Plan as small pull requests</h2>
<ol class="prs">
<li><strong>Add the <code>RowDef</code> types and the parser</strong> with unit tests, unused by production code.</li>
<li><strong>Use the parser in <code>buildForms</code></strong> and adapt the layout engine to read typed rows (one row type per commit if it helps the reviewer). Delete <code>validate.ts</code>.</li>
<li><strong>Remove <code>Row</code>, <code>rowsOf</code>' leaks and <code>num()</code> call sites</strong> outside the parser.</li>
</ol>
<p>Pure refactoring: behaviour and messages stay the same, so no toggle is needed. Best done together with or right after <a href="02-layout-engine-row-renderers.html">R02</a>, since every renderer will take a typed row.</p>

<h2>Principles involved</h2>
<p>{link("parse-dont-validate.html","Parse, don't validate")}, {link("ubiquitous-language.html","Ubiquitous language and naming")}, {link("dry.html","DRY")}.</p>
""",
srcs=[("Alexis King – Parse, don't validate (2019)","https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/"),
      ("TypeScript Handbook – Narrowing (discriminated unions)","https://www.typescriptlang.org/docs/handbook/2/narrowing.html")]))

# ---------------------------------------------------------------- R04
R.append(dict(
file="04-one-domain-language.html",
title="R04 · One language in the code: English names, Swedish at the edges",
short="Internal identifiers mix Swedish and English (vittnen, intygare, kraver, byggd, namn, tid, gem, stip). Use English everywhere inside, keep Swedish only for what users see, and add a glossary.",
lead="The project rule is 'code in English, user-facing text in Swedish'. The data model breaks that rule in many places, mostly because names were copied from the Python prototype's JSON and Excel columns.",
meta=[("Impact","medium"),("Effort","low–medium"),("Risk","low")],
body=f"""
<div class="callout note"><p><strong>In short:</strong> rename the Swedish and abbreviated identifiers in the kernel model to English words a newcomer understands, keep the Swedish words only where a person reads them (UI, Excel headings, warnings, the definitions workbook), and add a glossary that connects the two.</p></div>

<h2>Where we are today</h2>
<table>
<tr><th>Today</th><th>Where</th><th>Proposed</th></tr>
<tr><td><code>titel</code>, <code>vittnen</code>, <code>intygare</code>, <code>kraver</code>, <code>byggd</code>, <code>radio_labels</code></td><td><code>TemplateEntry</code> (<code>model/template.ts</code>)</td><td><code>title</code>, <code>witnesses</code>, <code>certifiers</code>, <code>requiredAttachments</code>, <code>builtAt</code>, <code>choiceLabels</code></td></tr>
<tr><td><code>namn</code>, <code>id</code>, <code>tid</code>, <code>status: string</code></td><td><code>SignatureSummary</code> (<code>import/checks.ts</code>)</td><td><code>signerName</code>, <code>signerId</code>, <code>signedAt</code>, <code>status: SignatureStatus</code></td></tr>
<tr><td><code>gem</code>, <code>stip</code></td><td><code>Definitions</code></td><td><code>sharedTexts</code>, <code>scholarships</code></td></tr>
<tr><td><code>t</code>, <code>g</code>, <code>txt</code>, <code>lw</code>, <code>M</code>, <code>CW</code>, <code>nW</code>, <code>nCert</code></td><td><code>layoutEngine.ts</code>, <code>validate.ts</code></td><td><code>fill</code>, <code>shared</code>, <code>rowText</code>, <code>labelWidth</code>, <code>MARGIN</code>, <code>CONTENT_WIDTH</code>, <code>witnessCount</code>, <code>certifierCount</code></td></tr>
<tr><td><code>KIND_OTHER = "övrigt"</code> used as both code and display text</td><td><code>import/classify.ts</code></td><td><code>kind: "other"</code> in code; <code>"övrigt"</code> only in the Swedish message catalogue</td></tr>
<tr><td><code>"OK"</code>, <code>"OGILTIG"</code>, <code>"ÄNDRAD EFTER SIGNERING"</code> compared as strings</td><td><code>signatures.ts</code>, <code>checks.ts</code>, <code>reviewBook.ts</code></td><td><code>type SignatureStatus = "valid" | "invalid" | "modifiedAfterSigning" | "unreadable"</code></td></tr>
<tr><td><code>mapp</code>, <code>granskning</code>, … as array literals of headers</td><td><code>reviewBook.ts</code></td><td>Column definitions with an English id and a Swedish heading</td></tr>
</table>

<h2>Why it matters</h2>
<ul>
<li>A future maintainer may not speak Swedish (exchange students are common at the nations). Mixed names force them to guess which words are domain terms and which are just names.</li>
<li>Display strings used as identifiers break silently when someone improves a Swedish wording. <code>NOTE_PAPER_FORM = "pappersblankett"</code> is compared with <code>f.note !== NOTE_PAPER_FORM</code> in <code>reviewBook.ts</code>; changing the wording of the note changes program behaviour.</li>
<li>Single-letter helper names (<code>t</code>, <code>g</code>) are invisible to search and to hover documentation.</li>
</ul>

<h2>Proposal</h2>
{compare('''export interface SignatureSummary {
  /** "OK", "OGILTIG", "ÄNDRAD EFTER SIGNERING" or "FEL: …" */
  status: string;
  namn: string;
  id: string;
  tid: string;
}
...
if (s.status !== "OK") w.push(`signatur av ${s.namn || "?"}: ${s.status}`);''','''export type SignatureStatus =
  | "valid" | "invalid" | "modifiedAfterSigning" | "unreadable";

export interface SignatureSummary {
  status: SignatureStatus;
  signerName: string;
  signerId: string;
  signedAt: Date | null;
}
...
if (s.status !== "valid") warnings.push(
  warning("signatureNotValid", { signer: s.signerName, status: s.status }));''')}
<p>The Swedish words move to a single message catalogue (designed in <a href="07-structured-warnings.html">R07</a>):</p>
{code('''// ui-text/sv.ts
export const signatureStatusText: Record<SignatureStatus, string> = {
  valid: "OK", invalid: "OGILTIG", modifiedAfterSigning: "ÄNDRAD EFTER SIGNERING", unreadable: "KUNDE INTE LÄSAS",
};''')}

<h3>A glossary in the docs</h3>
<p>Add <code>docs/GLOSSARY.md</code> (or a section of <code>ARCHITECTURE.md</code>) with one row per domain word: English code name, Swedish word the committee uses, and a one-line meaning. For example <em>certifier</em> = <em>intygare</em> = "a person who confirms facts in the application, e.g. a supervisor". This is DDD's "ubiquitous language": the code, the docs and the conversations with the committee use the same words, and the glossary is the translation table.</p>

<h2>Plan as small pull requests</h2>
<ol class="prs">
<li><strong>Add the glossary</strong> (documentation only).</li>
<li><strong>Rename layout helpers and constants</strong> (<code>t</code>, <code>g</code>, <code>txt</code>, <code>M</code>, <code>CW</code>, <code>lw</code>). Editor "rename symbol", no logic change.</li>
<li><strong>Introduce <code>SignatureStatus</code></strong> and the file-kind union; map to Swedish at the workbook and UI.</li>
<li><strong>Rename <code>TemplateEntry</code> fields</strong>. This changes the JSON in <code>mallar/index.json</code>, so do it as part of the index v2 switch in <a href="01-retire-python-parity.html">R01</a> rather than separately.</li>
</ol>

<h2>Principles involved</h2>
<p>{link("ubiquitous-language.html","Ubiquitous language and naming")}, {link("separation-of-concerns.html","Separation of concerns")} (presentation text vs. logic).</p>
""",
srcs=[("Martin Fowler – Ubiquitous Language","https://martinfowler.com/bliki/UbiquitousLanguage.html")]))

# ---------------------------------------------------------------- R05
R.append(dict(
file="05-form-semantics-in-the-workbook.html",
title="R05 · Move form-specific rules out of the code",
short="The kernel hardcodes field names such as personnummer, uu_anvandarnamn, vittne1_namn and stip_goransson_sandviken_stud. Describe these meanings in the definitions workbook instead, so a new form needs no code change.",
lead="The architecture promises that 'change texts, add a question, add a form' happens in Excel only. A handful of hardcoded field names quietly break that promise.",
meta=[("Impact","high"),("Effort","medium"),("Risk","medium – changes the workbook format")],
body=f"""
<div class="callout note"><p><strong>In short:</strong> give rows an optional <em>role</em> (what the field means: applicant name, personal number, university login, witness name …) and an optional <em>review flag</em> (a warning to show when the box is ticked). The import checks then look up fields by role, not by name. Renaming a field, or adding a scholarship that needs special attention, becomes a workbook edit.</p></div>

<h2>Where we are today</h2>
<table>
<tr><th>Hardcoded name</th><th>Where</th><th>What it is used for</th></tr>
<tr><td><code>personnummer</code>, <code>fodelsedatum</code></td><td><code>inspectFile.ts:205–210</code></td><td>Check digit and "neither personal number nor birth date"</td></tr>
<tr><td><code>namn</code>, <code>uu_anvandarnamn</code></td><td><code>checks.ts:118–119</code></td><td>Recognise the applicant's signature</td></tr>
<tr><td><code>vittne${{i}}_namn</code>, <code>intygare_namn</code></td><td><code>checks.ts:125,136</code>, <code>layoutEngine.ts:592</code></td><td>Match witness and certifier signatures</td></tr>
<tr><td><code>fortsattning_bilaga</code></td><td><code>inspectFile.ts:216</code></td><td>"Text continues in a separate attachment"</td></tr>
<tr><td><code>stip_goransson_sandviken_stud</code></td><td><code>inspectFile.ts:217</code></td><td>A specific scholarship needs a thesis and study goals checked</td></tr>
<tr><td><code>DOC_TYPES</code> keyword lists</td><td><code>classify.ts</code></td><td>Recognise attachments such as Ladok transcripts</td></tr>
</table>
<p>If the nation renames the field <code>namn</code> to <code>fullstandigt_namn</code>, every signature check silently reports "sökanden har inte signerat". If a new scholarship needs special review, a developer must ship a new release.</p>

<h2>Proposal</h2>
<h3>1. A <code>roll</code> column in each form sheet</h3>
<p>Add an optional column <code>roll</code> (role). Allowed values are a short, fixed list that the program understands:</p>
<table>
<tr><th>roll (Swedish, in the workbook)</th><th>Role in code</th><th>Used by</th></tr>
<tr><td><code>sökandens namn</code></td><td><code>applicantName</code></td><td>signature matching</td></tr>
<tr><td><code>användarnamn</code></td><td><code>applicantLogin</code></td><td>signature matching (eduSign id)</td></tr>
<tr><td><code>personnummer</code></td><td><code>personalNumber</code></td><td>check-digit check</td></tr>
<tr><td><code>födelsedatum</code></td><td><code>birthDate</code></td><td>"personal number or birth date" rule</td></tr>
<tr><td><code>intygarens namn</code></td><td><code>certifierName</code></td><td>signature matching</td></tr>
</table>
<p>Witness name fields are created by the <code>vittnen</code> row itself, so their role is implicit and the layout records it in the template index.</p>

<h3>2. A <code>granska_om_ikryssad</code> column (review flag)</h3>
<p>For tick boxes and scholarships: a text that becomes a warning in the review workbook when the box is ticked. The Göransson-Sandviken rule moves from code to the <strong>Stipendier</strong> sheet; the "continues in an attachment" rule moves to that checkbox's row.</p>

<h3>3. Roles travel in the template index</h3>
{code('''// FieldPlacement gains two optional properties
export interface FieldPlacement {
  name: FieldKey; kind: FieldKind; page: number; rect: Rect; value?: string;
  role?: FieldRole;          // "applicantName" | "personalNumber" | "witnessName" | ...
  reviewIfTicked?: string;   // shown as a warning when ticked
  witnessNumber?: number;    // for role "witnessName"
}''')}
{compare('''export function checkRoles(values, sigs, nWitness, nCert) {
  ...
  const applicant = values.namn ?? "";
  const uid = (values.uu_anvandarnamn ?? "").trim().toLowerCase();
  ...
  for (let i = 1; i <= nWitness; i++) {
    const name = values[`vittne${i}_namn`] ?? "";''','''export function checkSigners(form: ReadForm, sigs: SignatureSummary[]) {
  const applicant = form.valueOf("applicantName");
  const login = form.valueOf("applicantLogin")?.toLowerCase();
  ...
  for (const witness of form.fieldsWithRole("witnessName")) {
    const name = form.values[witness.name];''')}
{compare('''export function tickWarnings(values: Values): string[] {
  const w: string[] = [];
  if (values.fortsattning_bilaga === "X")
    w.push("texten fortsätter i en separat bilaga");
  if (values.stip_goransson_sandviken_stud === "X")
    w.push("Göransson-Sandvikens studerandestipendium: ...");
  return w;
}''','''export function reviewFlags(form: ReadForm): Warning[] {
  return form.entry.fields
    .filter((f) => f.reviewIfTicked && form.values[f.name] === TICKED)
    .map((f) => warning("reviewFlag", { text: f.reviewIfTicked! }));
}''')}

<h3>4. Attachment keywords in the workbook too</h3>
<p>Add a sheet <strong>Bilagetyper</strong> (attachment kinds) with columns <code>nyckel</code>, <code>sökord</code> (keywords, <code>;</code>-separated) and <code>beskrivning</code>. The template index stores the list so imports do not need the workbook. The current <code>DOC_TYPES</code> become the starter workbook's rows.</p>

<h2>Plan as small pull requests</h2>
<ol class="prs">
<li><strong>Add <code>role</code> and <code>reviewIfTicked</code> to the model and parser</strong>, behind <code>features.fieldRoles</code> (off). The starter workbook gets the new columns filled in.</li>
<li><strong>Signature check by role</strong> when the toggle is on; by name when off.</li>
<li><strong>Personal-number and review-flag checks by role.</strong></li>
<li><strong>Attachment kinds sheet.</strong></li>
<li><strong>Toggle on by default, then remove it</strong> together with the hardcoded names. Update the workbook's <em>Läs mig</em> sheet.</li>
</ol>

<h2>Trade-offs</h2>
<p>The workbook gains two columns, which is slightly more for the nation's editor to learn. Both are optional, and the validator should explain mistakes in plain Swedish ("rollen 'personnumer' finns inte, menade du 'personnummer'?"). The alternative, a list of special names in code, is simpler only until the first rename.</p>

<h2>Principles involved</h2>
<p>{link("open-closed.html","Open/closed")}, {link("separation-of-concerns.html","Separation of concerns")} (policy vs. mechanism), {link("dry.html","DRY")} (field names defined in one place).</p>
""",
srcs=[("Open–closed principle – Wikipedia","https://en.wikipedia.org/wiki/Open%E2%80%93closed_principle")]))
