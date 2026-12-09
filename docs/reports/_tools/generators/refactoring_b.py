from common import code, compare, page
from refactoring_a import R, link, OUT, CR

# ---------------------------------------------------------------- R06
R.append(dict(
file="06-import-pipeline.html",
title="R06 · Restructure the import into a pipeline of file readers",
short="inspectFile is one function that classifies, checks signatures, reads three different kinds of form and builds a mutable report. Split it into detector + one reader per file kind, returning a typed result, and open each PDF once.",
lead="Importing is the part of the app that will grow most (Word files, new attachment types, better scan reading). Today every new kind of input means editing the middle of one 200-line file.",
meta=[("Impact","high"),("Effort","medium–high"),("Risk","medium")],
body=f"""
<div class="callout note"><p><strong>In short:</strong> make the import a clear pipeline: <em>detect</em> what a file is → hand it to the <em>reader</em> for that kind → <em>check</em> the result → <em>summarise</em> per applicant → <em>write</em> the workbook. Each reader implements one small interface, and the result is a discriminated union instead of a mutable object with optional parts.</p></div>

<h2>Where we are today</h2>
<ul>
<li><code>inspectFile.ts</code> builds a <code>FileReport</code> object and then mutates it in several places (<code>report.kind = …</code>, <code>report.note = …</code>, <code>report.paperPages.push</code>, <code>report.noteIsWarning = …</code>). Which fields are meaningful depends on which branch ran.</li>
<li><code>FileReport</code> has a <code>form</code> (digital), a <code>paperPages</code> array (scan) and a <code>kind: string</code> that is either a form id, an attachment key or a Swedish word such as <code>"bild"</code>. The type allows impossible combinations.</li>
<li>One PDF is parsed four times by different libraries (text inspector, field reader, signature inspector, rasterizer), and for flattened forms the rasterizer is opened again <em>for every page</em> that has tick boxes (<code>inspectFile.ts:184</code>).</li>
<li>Errors are swallowed with bare <code>catch {{}}</code> (lines 97, 111), so a developer debugging "fields could not be read" has nothing to go on.</li>
<li><code>applicant.ts</code> imports <code>tickWarnings</code> from <code>inspectFile.ts</code>: two steps of the pipeline depend on each other sideways.</li>
</ul>

<h2>Proposal</h2>
<div class="flow">
<div class="box"><b>1. Collect</b>walk applicant folders</div><div class="arrow">→</div>
<div class="box"><b>2. Detect</b>what is this file?</div><div class="arrow">→</div>
<div class="box core"><b>3. Read</b>one reader per kind</div><div class="arrow">→</div>
<div class="box"><b>4. Check</b>rules on the answers</div><div class="arrow">→</div>
<div class="box"><b>5. Summarise</b>per applicant</div><div class="arrow">→</div>
<div class="box edge"><b>6. Write</b>review workbook</div>
</div>

<h3>A typed result</h3>
{code('''export type FileResult =
  | { kind: "digitalForm"; file: FileRef; template: TemplateEntry; answers: Answers;
      filledHow: "fillable" | "flattened"; signatures: SignatureSummary[]; overflowing: FieldKey[] }
  | { kind: "paperForm";  file: FileRef; pages: ScannedPage[]; problems: Warning[] }
  | { kind: "attachment"; file: FileRef; attachmentKind: string; signatures: SignatureSummary[] }
  | { kind: "oldForm";    file: FileRef; formKind: string }
  | { kind: "unknownFormVersion"; file: FileRef; formId: string; versionCode: string }
  | { kind: "needsReview"; file: FileRef; reason: "image" | "scanWithoutMarks" | "otherFileType" | "unreadable" | "unrecognised";
      detail?: string };''')}
<p>Every later step uses a <code>switch (result.kind)</code>, and the compiler checks every case is handled. "What does the overview show for a scanned PDF without markers?" has one obvious place to look.</p>

<h3>Readers behind one interface</h3>
{code('''export interface FileReader {
  /** Cheap check: can this reader handle the file? (extension, footer code, has fields …) */
  accepts(file: OpenedFile): boolean;
  /** Reads the file. Never throws for a bad file; returns a needsReview result instead. */
  read(file: OpenedFile, ctx: ImportContext): Promise<FileResult>;
}

// Tried in order; first that accepts wins.
export const READERS: FileReader[] = [
  fillableFormReader,     // our form, fields still have values
  flattenedFormReader,    // our form, flattened by eduSign
  scannedPdfReader,       // PDF without text → treat pages as photos
  imageReader,            // .jpg/.png → paper form via markers + QR
  attachmentReader,       // keyword classification
  fallbackReader,         // needsReview
];''')}
<p>This is the extension point the Word-document feature needs: a <code>wordFormReader</code> becomes one more entry, developed behind a feature toggle, without touching the other readers. The same goes for HEIC photos.</p>

<h3>Open each file once</h3>
<p>Introduce an <code>OpenedFile</code> that lazily opens and caches each library's view of the bytes, and closes everything at the end:</p>
{code('''export class OpenedFile {
  constructor(readonly ref: FileRef, readonly bytes: Uint8Array, private readonly ports: ImportPorts) {}
  text = once(() => this.ports.textInspector.open(this.bytes));
  raster = once(() => this.ports.rasterizer.open(this.bytes));
  fields = once(() => this.ports.fieldReader.readFields(this.bytes));
  signatures = once(() => this.ports.signatures.inspect(this.bytes));
  async close() { await Promise.all([this.text.ifCreated((d) => d.close()), this.raster.ifCreated((d) => d.close())]); }
}''')}
<p>This lives in the kernel (it only uses ports), and fixes the "open the rasterizer per page" cost without changing any port.</p>

<h3>Keep the failure reason</h3>
{compare('''try {
  report.form = await readDigitalForm(...);
} catch {
  report.note = "blankettens fält kunde inte läsas – granska manuellt";
}''','''try {
  return await readDigitalForm(file, ctx);
} catch (error) {
  ctx.log.debug("reading fields failed", { file: file.ref.name, error });
  return needsReview(file, "unreadable", errorName(error));
}''')}

<h2>Plan as small pull requests</h2>
<ol class="prs">
<li><strong>Introduce <code>OpenedFile</code></strong> and use it inside today's <code>inspectFile</code> (performance fix, no structural change).</li>
<li><strong>Add the <code>FileResult</code> union</strong> and an adapter function from today's <code>FileReport</code>, so later steps can switch over one at a time.</li>
<li><strong>Extract readers</strong> one by one (image, scanned PDF, fillable, flattened, attachment). Each PR moves code and adds unit tests for that reader.</li>
<li><strong>Switch <code>applicant.ts</code> and <code>reviewBook.ts</code></strong> to <code>FileResult</code>; delete <code>FileReport</code>.</li>
<li><strong>Move value checks</strong> (<code>typedValueWarnings</code>, <code>tickWarnings</code>) to a <code>checks/</code> folder so <code>applicant.ts</code> no longer imports from <code>inspectFile.ts</code>.</li>
</ol>
<p>Behaviour is unchanged (same rows, same warnings), so the existing import tests guard each PR and no toggle is required. New readers built later (Word, HEIC) <em>are</em> features and go behind toggles.</p>

<h2>Principles involved</h2>
<p>{link("single-responsibility.html","SRP")}, {link("open-closed.html","Open/closed")}, {link("functional-core-imperative-shell.html","Functional core, imperative shell")}, {link("parse-dont-validate.html","Parse, don't validate")} (the union makes impossible states unrepresentable).</p>
""",
srcs=[("Refactoring.guru – Replace Conditional with Polymorphism","https://refactoring.guru/replace-conditional-with-polymorphism"),
      ("TypeScript Handbook – Narrowing (discriminated unions, exhaustiveness)","https://www.typescriptlang.org/docs/handbook/2/narrowing.html")]))

# ---------------------------------------------------------------- R07
R.append(dict(
file="07-structured-warnings.html",
title="R07 · Structured warnings and one Swedish message catalogue",
short="Warnings are Swedish strings built all over the kernel and then compared, joined and coloured. Make them small data objects with a code and severity, and turn them into Swedish text in one place.",
lead="The kernel decides what is wrong; the reviewer needs to read it in Swedish. Today those two jobs happen in the same line of code, in more than a dozen files.",
meta=[("Impact","medium"),("Effort","medium"),("Risk","low")],
body=f"""
<div class="callout note"><p><strong>In short:</strong> a warning becomes <code>{{ code, severity, params }}</code>. A message catalogue <code>sv.ts</code> turns codes into text. Tests assert on codes (stable) instead of sentences (fragile), the workbook can colour by severity, and translating the UI to English later is one new file.</p></div>

<h2>Where we are today</h2>
{code('''// checks.ts
w.push(`${sigs.length} av ${expected} signaturer`);
w.push("samma person har signerat mer än en gång");
w.push(`vittne ${i} (${name}) har inte signerat`);
// applicant.ts
warnings.push(...f.form.warnings.map((w) => `${entry.id}: ${w}`));
// reviewBook.ts
const noteIsProblem = !!f.note && f.note !== NOTE_PAPER_FORM;''')}
<ul>
<li>Swedish sentences are written in <code>checks.ts</code>, <code>inspectFile.ts</code>, <code>applicant.ts</code>, <code>scans.ts</code>, <code>classify.ts</code>, <code>buildForms.ts</code>, <code>importTerm.ts</code>, <code>texts.ts</code>, <code>validate.ts</code> and <code>definitions.ts</code>.</li>
<li>Whether something is a problem is sometimes encoded in a separate boolean (<code>noteIsWarning</code>) and sometimes by comparing the text (<code>f.note !== NOTE_PAPER_FORM</code>).</li>
<li>Tests must contain the exact Swedish sentence, so improving a wording breaks tests that are really about logic.</li>
</ul>

<h2>Proposal</h2>
{code('''// kernel/model/warning.ts
export type Severity = "info" | "review" | "problem";
export type Warning =
  | { code: "notSigned" }
  | { code: "signatureCount"; found: number; expected: number }
  | { code: "signedTwice" }
  | { code: "witnessNotSigned"; witness: number; name: string }
  | { code: "personalNumberInvalid"; reason: "length" | "date" | "checkDigit" }
  | { code: "textOverflow"; field: string }
  | { code: "missingAttachment"; attachment: string }
  | { code: "paperForm" }                      // informational
  | { code: "reviewFlag"; text: string }
  | ...;

export const SEVERITY: Record<Warning["code"], Severity> = {
  notSigned: "problem", signatureCount: "problem", signedTwice: "problem",
  witnessNotSigned: "problem", personalNumberInvalid: "problem", textOverflow: "review",
  missingAttachment: "problem", paperForm: "info", reviewFlag: "review", ...
};''')}
{code('''// ui-text/sv.ts – every Swedish sentence the importer produces, in one file
export function warningText(w: Warning): string {
  switch (w.code) {
    case "notSigned": return "inte signerad";
    case "signatureCount": return `${w.found} av ${w.expected} signaturer`;
    case "signedTwice": return "samma person har signerat mer än en gång";
    case "witnessNotSigned": return `vittne ${w.witness} (${w.name}) har inte signerat`;
    case "personalNumberInvalid":
      return { length: "personnummer: ska vara 12 siffror", date: "personnummer: ogiltigt datum",
               checkDigit: "personnummer: fel kontrollsiffra" }[w.reason];
    ...
  }
}''')}
<p>Because the <code>switch</code> covers a union, forgetting the Swedish text for a new code is a compile error. A reviewer of a PR that adds a check sees the logic in one file and the wording in another, which matches the two questions they ask: "is the rule right?" and "is the sentence clear?".</p>

<h3>What the review workbook gains</h3>
<p>With severities, the overview can colour <em>problem</em> red, <em>review</em> yellow and <em>info</em> grey, and sort applicants with problems first. Today every non-empty warning cell is equally red.</p>

<h3>Also for build errors</h3>
<p>Definition errors get the same treatment, with location data: <code>{{ code: "unknownRowType", sheet: "ansokan", row: 14, value: "fätl" }}</code>. The text is identical to today, but the UI could also show a "Visa i Excel" hint and group errors per sheet.</p>

<h2>Plan as small pull requests</h2>
<ol class="prs">
<li><strong>Add <code>Warning</code>, <code>SEVERITY</code> and <code>sv.ts</code></strong> with all current sentences (copied verbatim). Unit test: every code has text.</li>
<li><strong>Convert import checks</strong> (<code>checks.ts</code>, value checks) to return <code>Warning[]</code>; convert to text in <code>reviewBook.ts</code>. Tests change from sentences to codes.</li>
<li><strong>Convert scan and classification notes.</strong> Delete <code>noteIsWarning</code> and <code>NOTE_PAPER_FORM</code>.</li>
<li><strong>Severity colours in the workbook</strong> (small visible change; mention it in the release notes).</li>
<li><strong>Convert definition errors.</strong></li>
</ol>

<h2>Principles involved</h2>
<p>{link("separation-of-concerns.html","Separation of concerns")}, {link("dry.html","DRY")}, {link("open-closed.html","Open/closed")}.</p>
"""))

# ---------------------------------------------------------------- R08
R.append(dict(
file="08-errors-and-file-access.html",
title="R08 · One way to handle errors and locked files",
short="The 'file is open in Excel' translation is copy-pasted four times, and some errors are swallowed. Introduce a small helper for file access with friendly errors, and a rule for when to catch.",
lead="Error handling is where a junior maintainer most often guesses. A few explicit rules and one helper remove the guessing.",
meta=[("Impact","medium"),("Effort","low"),("Risk","low")],
body=f"""
<div class="callout note"><p><strong>In short:</strong> wrap the four try/catch blocks that turn <code>FileBusyError</code> into a Swedish <code>UserError</code> in one helper, stop swallowing unexpected errors without a trace, and write down three rules for errors in <code>CONTRIBUTING</code>/<code>ARCHITECTURE.md</code>.</p></div>

<h2>Where we are today</h2>
{code('''// buildForms.ts:83
} catch (e) {
  if (e instanceof FileBusyError) throw new DefinitionError(`${DEFINITIONS_FILE} är låst. Stäng filen i Excel och försök igen.`);
  throw e;
}
// buildForms.ts:134
  if (e instanceof FileBusyError) throw new DefinitionError(`${baseName(outPath)} är öppen i ett annat program. ...`);
// importTerm.ts:92
  if (e instanceof FileBusyError) throw new UserError(`Kunde inte spara ${WORKBOOK_FILE}: filen är öppen i Excel. ...`);
// importTerm.ts:135
  if (e instanceof FileBusyError) throw new UserError(`${WORKBOOK_FILE} är öppen i Excel. Stäng den och kör igen.`);''')}
<p>Four slightly different sentences for the same situation, and a <code>DefinitionError</code> (a mistake in the workbook) used for "a PDF is open in another program", which is not a definition mistake. <code>readTemplateIndex</code> calls <code>JSON.parse</code> with no handling, so a damaged <code>index.json</code> shows "Ett oväntat fel inträffade: Unexpected token …".</p>

<h2>Proposal</h2>
{code('''// kernel/project/safeFiles.ts
/** Reads a file; if another program holds it, throws a UserError that tells the user to close it. */
export async function readUserFile(fs: FileSystem, path: string): Promise<Uint8Array> {
  try { return await fs.readFile(path); }
  catch (e) { throw friendly(e, path, "read"); }
}
export async function writeUserFile(fs: FileSystem, path: string, data: Uint8Array): Promise<void> {
  try { await fs.writeFile(path, data); }
  catch (e) { throw friendly(e, path, "write"); }
}
function friendly(e: unknown, path: string, op: "read" | "write"): unknown {
  return e instanceof FileBusyError ? new FileInUseError(baseName(path), op) : e;
}''')}
<p><code>FileInUseError extends UserError</code> and its Swedish message comes from the message catalogue (<a href="07-structured-warnings.html">R07</a>): "<em>ansokningar.xlsx är öppen i ett annat program (oftast Excel). Stäng den och försök igen.</em>"</p>

<h3>Three rules to write down</h3>
<ol>
<li><strong>Throw <code>UserError</code> only for things the user can fix</strong>, with a message that says what to do. Everything else is a bug and should surface as one.</li>
<li><strong>Catch only where you can do something useful</strong>: turn it into a user message, or record it on a file result and continue with the next file. Never <code>catch {{}}</code> without either logging the original error or keeping it as <code>cause</code>.</li>
<li><strong>Adapters translate library errors</strong> into port-level errors (<code>FileBusyError</code>, "not a PDF") and never leak library error types into the kernel.</li>
</ol>

<h3>A debug log</h3>
<p>The <code>Reporter</code> port has <code>info</code> and <code>warn</code>. Add <code>debug(message, details)</code>, which the app writes to a log file next to the workbook (or a "Visa tekniska detaljer" section in the UI) and the CLI prints with <code>--verbose</code>. Then "granska manuellt" warnings can always be traced back to a technical cause when someone reports a bug.</p>

<h2>Plan as small pull requests</h2>
<ol class="prs">
<li><strong>Add <code>readUserFile</code>/<code>writeUserFile</code> and <code>FileInUseError</code></strong>; replace the four blocks.</li>
<li><strong>Handle a damaged or old-format <code>index.json</code></strong> with a clear message.</li>
<li><strong>Add <code>Reporter.debug</code></strong> and record swallowed errors through it.</li>
<li><strong>Document the three rules</strong> in <code>docs/ARCHITECTURE.md</code> (Maintenance guide).</li>
</ol>

<h2>Principles involved</h2>
<p>{link("dry.html","DRY")}, {link("kiss.html","KISS")}, {link("separation-of-concerns.html","Separation of concerns")}.</p>
"""))

# ---------------------------------------------------------------- R09
R.append(dict(
file="09-use-cases-and-composition.html",
title="R09 · Smaller dependency bundles, lazy adapters and a config object",
short="Use cases receive large port bundles; the two composition roots repeat each other; the app loads every heavy library at start-up. Give each step only what it needs, share one wiring table, and load heavy adapters on first use.",
lead="Dependency injection is already done well here: everything is passed in from two composition roots. The next step is to make what is passed smaller and the wiring itself easier to change.",
meta=[("Impact","medium"),("Effort","low–medium"),("Risk","low")],
body=f"""
<div class="callout note"><p><strong>In short:</strong> (1) functions take only the ports they use (<code>Pick&lt;…&gt;</code> or small context objects), (2) the Tauri and Node roots share one list of adapters and differ only where the platform differs, (3) OpenCV, pdf.js and zxing load lazily, and (4) a typed <code>AppConfig</code> carries settings and feature toggles into the use cases.</p></div>

<h2>Where we are today</h2>
<ul>
<li><code>inspectFile(ports: ImportPorts, …)</code> receives the file system, field reader, text inspector, rasterizer, signature inspector, workbook store and scan ports, although it never uses the workbook store. Tests must therefore build the whole bundle.</li>
<li><code>composition/tauri.ts</code> and <code>composition/node.ts</code> list the same 12 adapters; a new port means editing both, which <code>CLAUDE.md</code> has to remind people of.</li>
<li><code>ui/main.ts:30</code> calls <code>createTauriPorts()</code> at module load, so OpenCV's large WebAssembly module is pulled in before the window is even shown (<code>node.ts</code> already loads OpenCV lazily; the app does not).</li>
<li>Settings travel as loose options (<code>{{ scanMarks, reporter }}</code>); there is no place for feature toggles yet, which the new contribution rules require.</li>
</ul>

<h2>Proposal</h2>
<h3>1. Narrow parameters</h3>
{compare('''export async function inspectFile(
  ports: ImportPorts, index: TemplateIndex, file: FileRef,
): Promise<FileReport>''','''type InspectDeps = Pick<ImportPorts,
  "fs" | "textInspector" | "fieldReader" | "rasterizer" | "signatures" | "scans">;

export async function inspectFile(
  deps: InspectDeps, index: TemplateIndex, file: FileRef,
): Promise<FileResult>''')}
<p>The signature now documents exactly which libraries the function can touch, and a test passes only those fakes.</p>

<h3>2. One wiring table, two platforms</h3>
{code('''// composition/shared.ts – adapters that are the same everywhere
export const sharedAdapters = () => ({
  spreadsheet: new ReadExcelFileSpreadsheetReader(),
  metrics: new StandardFontMetrics(),
  renderer: new PdfLibFormRenderer(),
  fieldReader: new PdfLibFieldReader(),
  signatures: new PkijsSignatureInspector(),
  workbooks: new ExcelJsReviewWorkbookStore(),
  hasher: new WebCryptoHasher(),
  clock: new SystemClock(),
  markers: new ArucoQrMarkerEncoder(),
});

// composition/tauri.ts – only what differs
export function createTauriPorts(config: AppConfig): AllPorts {
  return { ...sharedAdapters(), fs: new TauriFileSystem(),
           textInspector: lazy(() => import("./tauriPdf").then((m) => m.textInspector())), ... };
}''')}
<p>The architecture test can then also assert "every port in <code>AllPorts</code> is provided by both roots", replacing a sentence in <code>CLAUDE.md</code> with a check.</p>

<h3>3. Lazy heavy adapters</h3>
<p>A tiny <code>lazyPort()</code> helper returns an object with the port's methods that loads the real adapter on the first call. The window appears faster, and a user who only builds forms never downloads OpenCV into memory.</p>

<h3>4. AppConfig and feature toggles</h3>
{code('''export interface AppConfig {
  scanMarks: boolean;
  features: FeatureToggles;    // { wordImport: false, versionCodeV2: false, ... }
}
export const DEFAULT_CONFIG: AppConfig = { scanMarks: true, features: DEFAULT_TOGGLES };''')}
<p>Use cases receive <code>config</code> as a parameter (dependency injection again), never read a global. The UI's settings panel and the CLI flags both produce an <code>AppConfig</code>. The toggle catalogue itself is the contribution-standards thread's topic; this report only gives it a place to live.</p>

<h3>5. Use-case objects (optional)</h3>
<p>If the number of use cases grows (e.g. "export to CSV", "re-check one applicant"), consider classes such as <code>new ImportApplications(deps, config).run(termDir)</code>. With three use cases, plain functions are simpler, so this is a "later, if needed" item.</p>

<h2>Plan as small pull requests</h2>
<ol class="prs">
<li><strong>Narrow kernel function parameters</strong> with <code>Pick</code>. Types only.</li>
<li><strong>Shared wiring + architecture test</strong> that both roots provide every port.</li>
<li><strong>Lazy OpenCV/zxing/pdf.js in the app.</strong> Measure start-up before and after in the PR description.</li>
<li><strong>Introduce <code>AppConfig</code></strong> with the scan-mark setting and an empty toggle set.</li>
</ol>

<h2>Principles involved</h2>
<p>{link("dependency-injection.html","Dependency injection")}, {link("interface-segregation.html","Interface segregation")}, {link("dependency-inversion.html","Dependency inversion")}, {link("dry.html","DRY")}.</p>
""",
srcs=[("Martin Fowler – Inversion of Control Containers and the Dependency Injection pattern","https://www.martinfowler.com/articles/injection.html"),
      ("Interface segregation principle – Wikipedia","https://en.wikipedia.org/wiki/Interface_segregation_principle")]))

# ---------------------------------------------------------------- R10
R.append(dict(
file="10-user-interface-structure.html",
title="R10 · Give the user interface a structure",
short="ui/main.ts mixes event wiring, state, HTML string building and error formatting. Split it into state, views and actions; build DOM nodes instead of HTML strings; keep it framework-free.",
lead="The window is small today (one file, 144 lines), which is the right moment to give it a shape before features such as an applicant list, settings or Word import make it grow.",
meta=[("Impact","medium"),("Effort","low–medium"),("Risk","low")],
body=f"""
<div class="callout note"><p><strong>In short:</strong> keep vanilla TypeScript (no framework to learn or update), but separate <em>state</em> (project folder, running job, last result), <em>views</em> (functions that turn state into DOM nodes) and <em>actions</em> (what a button does). Replace <code>innerHTML</code> string building with a tiny <code>h()</code> helper so escaping can never be forgotten.</p></div>

<h2>Where we are today</h2>
<ul>
<li><code>ui/main.ts</code> creates the ports, reads settings, defines the reporter, wires four buttons, formats errors and renders two result tables as HTML strings.</li>
<li>Results are built with template strings and <code>innerHTML</code> (three places). Every interpolation must remember <code>escapeHtml</code>; <code>renderBuild</code> interpolates <code>b.hash</code> and <code>b.pages</code> without escaping. They are safe today because they are numbers and hex, but the pattern relies on everyone remembering.</li>
<li>State lives in module-level variables (<code>projectDir</code>) and in the DOM (<code>disabled</code> flags, checkbox state).</li>
<li>The Tauri dialog plugin is imported directly in the UI, which <code>ARCHITECTURE.md</code> lists as one of the places to change if Tauri ever goes.</li>
</ul>

<h2>Proposal</h2>
<div class="layers">
<div><b>ui/main.ts</b> – start-up only: load config, create ports, mount the app</div>
<div><b>ui/state.ts</b> – <code>AppState</code> and a tiny store: <code>get()</code>, <code>update(fn)</code>, <code>subscribe(fn)</code></div>
<div><b>ui/actions.ts</b> – <code>chooseProject</code>, <code>createProject</code>, <code>build</code>, <code>importTerm</code>: call use cases, update state</div>
<div><b>ui/views/*.ts</b> – <code>projectCard(state)</code>, <code>buildCard(state)</code>, <code>importCard(state)</code>, <code>logView(state)</code>: return DOM nodes</div>
<div><b>ui/dom.ts</b> – <code>h(tag, props, ...children)</code>: creates elements, text is always a text node</div>
<div class="core"><b>FolderPicker port</b> – the folder dialog behind a port, so the UI does not import Tauri</div>
</div>
{compare('''function renderImport(res: ImportResult): string {
  const rows = res.applicants
    .map((a) => `<tr><td>${escapeHtml(a.folder)}</td>`
      + `<td>${escapeHtml(a.forms.join(", ") || "–")}</td>`
      + `<td class="${a.warnings.length ? "warn" : "ok"}">`
      + `${a.warnings.map(escapeHtml).join("<br>")
          || "Inga varningar"}</td></tr>`)
    .join("");
  return `<p>Klart. ...</p><table>...${rows}</table>`;
}''','''export function importResult(res: ImportResult): Node {
  return h("div", {},
    h("p", {}, "Klart. Resultatet finns i ", h("code", {}, res.workbookPath)),
    h("table", {},
      h("tr", {}, h("th", {}, "Sökande"), h("th", {}, "Blanketter"), h("th", {}, "Varningar")),
      ...res.applicants.map((a) => h("tr", {},
        h("td", {}, a.folder),
        h("td", {}, a.forms.join(", ") || "–"),
        h("td", { class: a.warnings.length ? "warn" : "ok" },
          a.warnings.length ? list(a.warnings) : "Inga varningar")))));
}''')}
<p>Strings passed to <code>h()</code> become text nodes, so escaping is automatic. Views are plain functions of state, so they can be unit-tested in Node with a DOM shim without starting Chrome.</p>

<h3>Why not a framework?</h3>
<p>React, Svelte or Vue would bring a build plugin, a component model and a release cadence that a volunteer maintainer has to keep up with, for a window with four cards. The <code>h()</code> helper is about 20 lines. If the UI ever grows into a real application (applicant list with filtering, inline review), re-evaluate; the state/views/actions split makes moving to a framework mechanical.</p>

<h3>Accessibility checks while we are here</h3>
<ul><li>Status messages ("Arbetar…", results) in an <code>aria-live="polite"</code> region, like the log already is.</li>
<li>Disabled buttons get a visible reason ("Välj en projektmapp först").</li>
<li>Errors focus the error box so screen readers announce them.</li></ul>

<h2>Plan as small pull requests</h2>
<ol class="prs">
<li><strong>Add <code>h()</code> and convert the three <code>innerHTML</code> renderers</strong>; remove <code>escapeHtml</code>.</li>
<li><strong>Introduce <code>AppState</code> and actions</strong>; views subscribe to state.</li>
<li><strong><code>FolderPicker</code> port</strong> with a Tauri adapter; the UI stops importing Tauri.</li>
<li><strong>Accessibility tweaks</strong>, verified with the existing Playwright smoke test plus an axe-core check if wanted.</li>
</ol>

<h2>Principles involved</h2>
<p>{link("separation-of-concerns.html","Separation of concerns")}, {link("kiss.html","KISS")}, {link("yagni.html","YAGNI")} (no framework yet), {link("dependency-inversion.html","Dependency inversion")} (folder picker port).</p>
"""))

# ---------------------------------------------------------------- R11
R.append(dict(
file="11-repository-and-test-cleanup.html",
title="R11 · Clean up the repository layout and the test suite",
short="Remove the prototype and duplicated sample data from the repository root, move the app to the root or keep app/ deliberately, organise src by feature, and give tests a mirror structure with shared builders.",
lead="A newcomer's first impression is the repository root. Today half of it is a Python tool the README says to ignore.",
meta=[("Impact","medium"),("Effort","low"),("Risk","low")],
body=f"""
<div class="callout note"><p><strong>In short:</strong> delete what history already keeps, decide on one place for sample data, group kernel code by feature (<code>build</code>, <code>import</code>, <code>scan</code>), mirror that structure in <code>test/</code>, and add test-data builders so tests read like specifications.</p></div>

<h2>Where we are today</h2>
<table>
<tr><th>Item</th><th>Status</th><th>Proposal</th></tr>
<tr><td><code>verktyg/</code>, <code>bygg_blanketter.bat</code>, <code>importera.bat</code>, <code>LÄS MIG.html</code></td><td>Python prototype</td><td>Delete (kept in git history; see <a href="01-retire-python-parity.html">R01</a>)</td></tr>
<tr><td><code>blanketter/</code>, <code>mallar/</code> at the root</td><td>Prototype output</td><td>Delete; generated files do not belong in git</td></tr>
<tr><td><code>exempel/</code> at the root</td><td>Identical copy of <code>app/test/fixtures/exempel/</code></td><td>Delete the root copy</td></tr>
<tr><td><code>blankettdefinitioner.xlsx</code> at the root</td><td>Copy of <code>app/resources/</code> and <code>app/test/fixtures/</code></td><td>Keep one starter workbook in <code>app/resources/</code>; tests use it or a dedicated fixture</td></tr>
<tr><td><code>app/</code> subfolder</td><td>Exists so the prototype could sit beside it</td><td>Optional: move <code>app/*</code> to the root once the prototype is gone (one PR, only paths change)</td></tr>
<tr><td><code>kernel/util/image.ts</code>, <code>kernel/util/path.ts</code></td><td>"util" folder</td><td>Move to where they are used (<code>scan/</code>, <code>project/</code>); "util" grows into a junk drawer</td></tr>
</table>

<h2>Organise the kernel by feature</h2>
{compare('''src/kernel/
  build/   (buildForms, definitions, layoutEngine,
            texts, validate, versionHash, wrap)
  import/  (applicant, checks, classify, importTerm,
            inspectFile, readFields, reviewBook,
            scans, signatures)
  model/   (errors, layout, scanMarks, template)
  ports/   (16 files + index)
  project/ (createProject, projectFiles)
  util/    (image, path)''','''src/kernel/
  definitions/  parse workbook → typed RowDef (R03)
  layout/       PageFlow, rows/*, layoutStyle (R02)
  build/        buildForms use case, versionCode
  import/       importTerm use case, pipeline, readers/* (R06)
  checks/       signatures, personal number, review flags
  scan/         markers, QR, page reading, image helpers
  review-book/  workbook columns and update rules
  messages/     Warning type + sv.ts catalogue (R07)
  project/      folder layout, safe file access (R08)
  ports/        unchanged''')}
<p>Each folder answers one question a maintainer asks ("how is a form laid out?", "how is a scan read?"). The architecture test keeps working because the rule is about <code>kernel/</code> as a whole.</p>

<h2>Tests</h2>
<ul>
<li><strong>Mirror the source tree</strong>: <code>test/kernel/layout/table.test.ts</code> next to <code>src/kernel/layout/rows/table.ts</code>. Today <code>kernel.test.ts</code> is one 171-line file covering ten modules.</li>
<li><strong>Builders for test data</strong> instead of hand-written objects:
{code('''const entry = aTemplate().withWitnesses(2).withField("namn", { role: "applicantName" }).build();
const sig = aSignature().by("Anna Andersson").valid().build();
expect(checkSigners(readForm(entry, { namn: "Anna Andersson" }), [sig])).toEqual([witnessMissing(1), witnessMissing(2)]);''')}</li>
<li><strong>Name tests as behaviour</strong>: <code>it("reports a witness who has not signed")</code> rather than <code>it("checkRoles 3")</code>. Most tests already do this; make it a review rule.</li>
<li><strong>Golden files</strong> for the template index and the review workbook replace the Python parity tests (see R01).</li>
<li><strong>Coverage report</strong> in CI (<code>vitest --coverage</code>), shown but not enforced; it helps reviewers spot untested branches in a PR.</li>
</ul>

<h2>Tooling</h2>
<ul>
<li>Formatting is described in <code>CLAUDE.md</code> ("2 spaces, double quotes …") but not enforced. Add Prettier (or Biome) with that configuration and a CI check, so style never comes up in review.</li>
<li>Add ESLint with <code>typescript-eslint</code>'s recommended rules plus <code>switch-exhaustiveness-check</code>, which pairs with the unions proposed in R03, R06 and R07.</li>
<li>The <code>typescript5</code> alias exists only so <code>documentation.test.ts</code> can use the compiler API. Keep it, but note in <code>package.json</code> why, and remove it once TypeScript 7 offers an API.</li>
</ul>

<h2>Plan as small pull requests</h2>
<ol class="prs">
<li><strong>Delete duplicated sample data and generated folders</strong> at the root.</li>
<li><strong>Delete the Python prototype</strong> (after R01's parity tests are gone).</li>
<li><strong>Add Prettier/ESLint with CI check</strong>; one formatting-only commit, then the config.</li>
<li><strong>Move kernel files into feature folders</strong> (moves only, one feature per PR to keep diffs readable).</li>
<li><strong>Split <code>kernel.test.ts</code></strong> to mirror the new folders and add builders.</li>
<li><strong>Optional: move <code>app/</code> to the repository root.</strong></li>
</ol>

<h2>Principles involved</h2>
<p>{link("separation-of-concerns.html","Separation of concerns")}, {link("yagni.html","YAGNI")}, {link("simple-design.html","Simple design")}.</p>
"""))

# ---------------------------------------------------------------- index
def build_index():
    from extras import X
    from common import difficulty
    cards = "".join(
        f'<a class="fcard" href="{r["file"]}"><div class="num">{r["title"].split(" · ")[0]}</div><h3>{r["title"].split(" · ")[1]}</h3><p>{r["short"]}</p>'
        + '<div class="meta">' + "".join(f'<span class="pill info">{k}: {v}</span>' for k, v in r["meta"][:2]) + difficulty(X[r["file"]]["level"], False) + "</div></a>" for r in R)
    body = f"""
<div class="callout note"><p><strong>The code base is already in good shape.</strong> It has a strict ports-and-adapters architecture that is enforced by tests, contract tests for every adapter, and documentation on every exported symbol. These reports do not propose a rewrite. They remove what only existed for compatibility with the Python prototype, and they reshape the three places that will grow fastest (form layout, import, user interface) so that new features land as new files instead of edits in the middle of long functions.</p></div>

<h2>What the app does today</h2>
<div class="flow">
<div class="box"><b>Create project</b>copies the starter <code>blankettdefinitioner.xlsx</code></div>
<div class="box"><b>Build forms</b>workbook → validate → layout (sv + en) → fillable PDF + version code + scan marks → <code>blanketter/</code>, <code>mallar/index.json</code></div>
<div class="box"><b>Import applications</b>per applicant folder: classify each file, check signatures, read fillable / flattened / photographed forms, check personal numbers and attachments → <code>ansokningar.xlsx</code>, keeping the committee's columns</div>
</div>
<p>About 6 000 lines of TypeScript in <code>app/src</code> including documentation comments (kernel ≈ 4 300, adapters ≈ 1 400, UI and wiring ≈ 300), 16 ports, 17 adapters, and a test suite with unit, contract, architecture, documentation, parity and paper-scan end-to-end tests.</p>

<h2>The reports</h2>
<div class="grid-cards">{cards}</div>

<h2>Suggested order</h2>
<p>Each report is split into PRs that are small, single-topic and reviewable on their own, in line with the trunk-based workflow. Pure refactorings keep behaviour identical and are guarded by tests; changes that alter behaviour or file formats go behind an opt-in feature toggle first.</p>
<table>
<tr><th>Phase</th><th>Reports</th><th>Why this order</th></tr>
<tr><td>1. Safety net</td><td>R01 PR 1 (golden + property tests), R11 PR 3 (formatter/linter)</td><td>Everything later is checked by these.</td></tr>
<tr><td>2. Remove legacy</td><td>R01, R11 PRs 1–2</td><td>Frees the layout engine from the "do not touch" rule.</td></tr>
<tr><td>3. Core model</td><td>R03, R04, R07</td><td>Typed definitions, one language, structured warnings: the vocabulary every later change uses.</td></tr>
<tr><td>4. Reshape growth areas</td><td>R02, R06, R05</td><td>Row renderers and import readers are the extension points for new row types, Word import and new checks.</td></tr>
<tr><td>5. Edges</td><td>R08, R09, R10, R11 PRs 4–6</td><td>Errors, wiring, UI and folder layout; independent and low risk.</td></tr>
</table>

<h2>What should not change</h2>
<ul>
<li><strong>Ports and adapters</strong>, the architecture test and the contract tests. They are the reason a library swap has already been a one-file change twice.</li>
<li><strong>"Adapters report facts, the kernel decides."</strong></li>
<li><strong>Works offline</strong>, and the review workbook is edited in place without touching the committee's columns.</li>
<li><strong>Mandatory documentation banners and TSDoc</strong> (the documentation report expands on this).</li>
</ul>

<p>The principles behind these proposals each have their own report: <a href="../principles/index.html">Coding principles</a>.</p>
"""
    page(f"{OUT}/index.html", "Refactoring reports",
         "Proposals to keep the Stipendieverktyg code base healthy, readable and easy to extend, now that it no longer needs to be compatible with the Python prototype.",
         body, '<a href="index.html">Refactoring reports</a> · <a href="../principles/index.html">Coding principles</a>',
         meta=[("Reports", str(len(R))), ("Status", "proposal")])

def build_all():
    for r in R:
        from extras import X
        e = X[r["file"]]
        page(f"{OUT}/{r['file']}", r["title"], r["lead"], r["body"], CR + r["title"].split(" · ")[0], r.get("meta"), r.get("srcs"),
             level=e["level"], eli5=e["eli5"], drawing=e["drawing"])
    build_index()
