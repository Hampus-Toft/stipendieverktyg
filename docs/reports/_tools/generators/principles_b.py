from common import code, compare, page
from principles_a import P, std, rf, OUT, CR

# ------------------------------------------------ DI
P.append(dict(file="dependency-injection.html", title="Dependency injection (DI)",
group="Architecture",
short="Give objects the things they need from the outside, instead of letting them create or look them up.",
lead="DIP says depend on abstractions; DI is the practical technique for handing the concrete implementation in.",
body=std(
"""<p>Martin Fowler named the pattern in 2004 (<em>Inversion of Control Containers and the Dependency Injection pattern</em>). A piece of code receives its collaborators through constructor parameters, function parameters or setters, and some outer piece of code (an <em>assembler</em>, here called the <em>composition root</em>) decides which concrete implementations to pass.</p>
<p>DI needs no framework. Passing an object as a parameter <em>is</em> dependency injection.</p>""",
"""<p>It lets the same kernel run in three environments: the Tauri app, the Node command line, and tests with in-memory fakes. It also makes feature toggles easy: a toggle can choose which implementation the composition root passes.</p>""",
"""<ul><li>Two composition roots (<code>composition/tauri.ts</code>, <code>composition/node.ts</code>) are the only places that create adapters.</li>
<li>Use cases take ports as their first parameter: <code>buildForms(ports, projectDir, opts)</code>.</li>
<li>Adapters receive library entry points by injection too: <code>new PdfJsTextInspector(getDocument, params)</code>, <code>new OpenCvScanRectifier(loadOpenCvFromPackage)</code>. That is why the same adapter works in the browser and in Node.</li>
<li>Time is injected (<code>Clock</code>, with <code>FixedClock</code> for tests), so builds are reproducible in tests.</li></ul>""",
"""<ul><li><code>ui/main.ts</code> creates the ports at module load (<code>const ports = createTauriPorts()</code>) as a module-level singleton; it should be created in a start function and passed to views/actions.</li>
<li>The two roots duplicate the list of shared adapters.</li>
<li>Configuration (scan marks today, feature toggles tomorrow) has no injected object yet.</li></ul>""",
f"""{code('''// composition/tauri.ts
export function createApp(config: AppConfig) {
  const ports = createTauriPorts(config);
  return {
    build: (projectDir: string, reporter: Reporter) => buildForms(ports, projectDir, { ...config, reporter }),
    importTerm: (termDir: string, projectDir: string, reporter: Reporter) =>
      importTerm(ports, { termDir, projectDir, reporter, features: config.features }),
  };
}
// ui/main.ts
const app = createApp(loadConfig());
mountUi(document.body, app);''')}
<p>Prefer <strong>constructor/parameter injection</strong>. Avoid a "service locator" (a global registry that code asks for things), because it hides dependencies again.</p>""",
"""<p>A DI container library (InversifyJS, tsyringe …) would add decorators, reflection metadata and a learning curve for 16 ports that are wired in 60 lines. Hand-written composition roots are clearer at this size.</p>""",
"""<ul><li>Does new code create an adapter or read a global outside a composition root?</li>
<li>Can the new function be tested by passing fakes, without module mocking?</li>
<li>Is the new setting passed in through config, not read from <code>localStorage</code> deep inside?</li></ul>""",
f'{rf("09-use-cases-and-composition.html","R09 Composition")}, {rf("10-user-interface-structure.html","R10 UI structure")}'),
srcs=[("Martin Fowler – Inversion of Control Containers and the Dependency Injection pattern","https://www.martinfowler.com/articles/injection.html")]))

# ------------------------------------------------ DRY
P.append(dict(file="dry.html", title="Don't repeat yourself (DRY)",
group="Everyday",
short="Every piece of knowledge should have one authoritative place in the system. Duplicated knowledge, not duplicated text, is the problem.",
lead="One of the most quoted and most misunderstood principles. It is about knowledge, not about lines that look alike.",
body=std(
"""<p>Andy Hunt and Dave Thomas (<em>The Pragmatic Programmer</em>, 1999): <em>"Every piece of knowledge must have a single, unambiguous, authoritative representation within a system."</em></p>
<p>Two lines that look the same but encode different facts are <strong>not</strong> a DRY violation. Two lines that look different but encode the same fact (for example, the list of row types written in two files) <strong>are</strong>.</p>""",
"""<p>When the same fact lives in two places, they drift. A volunteer maintainer updates one and does not know about the other, and the bug appears months later during an application round.</p>""",
"""<ul><li>Folder and file names (<code>blanketter</code>, <code>mallar</code>, <code>index.json</code>, …) are defined once in <code>project/projectFiles.ts</code>.</li>
<li>Scan-mark geometry is defined once in <code>model/scanMarks.ts</code> and used by both building and reading.</li>
<li>Cell parsing rules (<code>split</code>, <code>num</code>) are shared by validation and layout.</li></ul>""",
"""<table><tr><th>Knowledge</th><th>Places it lives today</th></tr>
<tr><td>Which row types exist</td><td><code>validate.ts</code> type sets; <code>layoutEngine.ts</code> <code>if</code> chain</td></tr>
<tr><td>Which field names a row creates</td><td><code>validate.ts</code> lines 96–104; the layout methods</td></tr>
<tr><td>"File is open in Excel" message</td><td>4 slightly different sentences in <code>buildForms.ts</code> and <code>importTerm.ts</code></td></tr>
<tr><td>Field names with special meaning</td><td><code>checks.ts</code>, <code>inspectFile.ts</code>, and the definitions workbook</td></tr>
<tr><td>List of shared adapters</td><td>both composition roots</td></tr>
<tr><td>Timestamp formatting</td><td><code>formatTimestamp</code> (local) and <code>formatSigningTime</code> (UTC), similar code</td></tr></table>""",
f"""<p>Pick the authoritative place, derive everything else from it, and let the compiler check the derivation:</p>
{code('''// the ONE list of row types; validation, layout and docs derive from it
export const ROW_RENDERERS = { text: textRow, checkbox: checkboxRow, ... } satisfies Record<RowType, RowRenderer>;
export type RowType = keyof typeof ROW_RENDERERS;''')}
<p>Documentation counts too: the list of row types in <code>docs/ARCHITECTURE.md</code> and in the workbook's <em>Läs mig</em> sheet could be generated from the registry by a script.</p>""",
"""<p>Sandi Metz: <em>"duplication is far cheaper than the wrong abstraction"</em>. If two pieces of code look alike today but serve different purposes (e.g. witness name boxes and table cells both being text boxes), merging them into one parameterised function couples them, and the next change to one breaks the other. Wait until the duplication is clearly the <em>same knowledge</em>; the "rule of three" (abstract on the third occurrence) is a good default.</p>""",
"""<ul><li>Did this PR add a second copy of a list, constant or rule? Where is the first?</li>
<li>If the PR merges similar code, do both callers really change for the same reason?</li></ul>""",
f'{rf("02-layout-engine-row-renderers.html","R02 Layout engine")}, {rf("03-typed-form-definitions.html","R03 Typed definitions")}, {rf("08-errors-and-file-access.html","R08 Errors")}, {rf("09-use-cases-and-composition.html","R09 Composition")}'),
srcs=[("Don't repeat yourself – Wikipedia","https://en.wikipedia.org/wiki/Don%27t_repeat_yourself"),
      ("Sandi Metz – The Wrong Abstraction (2016)","https://sandimetz.com/blog/2016/1/20/the-wrong-abstraction")]))

# ------------------------------------------------ KISS
P.append(dict(file="kiss.html", title="Keep it simple (KISS)",
group="Everyday",
short="Prefer the simplest design that does the job; complexity must earn its place.",
lead="A principle from aircraft engineering that fits volunteer-maintained software especially well.",
body=std(
"""<p>The acronym is attributed to Kelly Johnson, lead engineer at Lockheed's Skunk Works: a jet should be repairable by an average mechanic in the field with basic tools. For software: the code should be maintainable by an average developer with ordinary knowledge, under time pressure, without the original author.</p>""",
"""<p>The future maintainer is likely a student in the committee, perhaps in their first year of a CS programme, working a few hours per term. Every clever trick is a trick they must learn first. Simplicity is a feature for this project, not a style preference.</p>""",
"""<ul><li>No UI framework; plain TypeScript and HTML.</li>
<li>No DI container; two hand-written composition roots.</li>
<li>Plain data in the template index (JSON) and the layout (<code>LayoutDocument</code>), easy to inspect.</li>
<li>Paper reading deliberately does not try handwriting recognition; it lists fields for manual entry.</li></ul>""",
"""<ul><li>The Python compatibility layer (<code>PyNum</code>, <code>pyDumps</code>, <code>pyRound2</code>) is complexity the problem does not need any more.</li>
<li>Very short names (<code>t</code>, <code>g</code>, <code>M</code>, <code>CW</code>) are "simple to type", not simple to read.</li>
<li>Four nearly identical error translations instead of one helper.</li></ul>""",
f"""<ul><li>Prefer a table of data over a hierarchy of classes.</li>
<li>Prefer plain functions over classes when there is no state.</li>
<li>Prefer one obvious way: one way to read files with friendly errors, one way to report a warning.</li>
<li>When a PR adds a library, ask whether 30 lines of our own code would do (the <code>h()</code> DOM helper in R10 is an example).</li></ul>
{compare('''x = typ === "kryss" ? pyInt(M) : { v: M + this.lw, int: this.lwInt };''','''const x = row.type === "checkbox" ? MARGIN : MARGIN + labelWidth;''')}""",
"""<p>Simple is not the same as easy or short. Splitting a 672-line class into 15 files (R02) makes each piece simple even though the file count grows. Removing necessary checks to make code shorter is not KISS.</p>""",
"""<ul><li>Could a first-year student explain what this code does after reading it once?</li>
<li>Does the PR add a dependency, pattern or abstraction? What simpler option was considered?</li></ul>""",
f'{rf("01-retire-python-parity.html","R01 Retire Python parity")}, {rf("08-errors-and-file-access.html","R08 Errors")}, {rf("10-user-interface-structure.html","R10 UI structure")}'),
srcs=[("KISS principle – Wikipedia","https://en.wikipedia.org/wiki/KISS_principle")]))

# ------------------------------------------------ YAGNI
P.append(dict(file="yagni.html", title="You aren't gonna need it (YAGNI)",
group="Everyday",
short="Do not build capability for a future that may not come; build it when it is needed.",
lead="From Extreme Programming: the cost of building, carrying and maintaining a speculative feature is paid even if the feature is never used.",
body=std(
"""<p>Martin Fowler's summary: a capability you think you will need later should usually not be built now. Its costs are real (building it, the delay to what you need now, carrying it in every later change, and repairing it when the guess was wrong) while its benefit is uncertain. YAGNI applies to <em>features</em>; it does <strong>not</strong> argue against keeping code easy to change.</p>""",
"""<p>A small team with little time should spend it on what the committee needs this term. It also guides <em>removal</em>: code kept "in case" (the Python prototype, compatibility with its number formats) costs attention on every change.</p>""",
"""<ul><li>The app has exactly three use cases and no speculative plugin system.</li>
<li>Paper scanning reads only tick boxes, the part that works reliably.</li></ul>""",
"""<ul><li>Parity with a prototype nobody runs any more.</li>
<li><code>verktyg/</code>, root <code>blanketter/</code>, <code>mallar/</code>, <code>exempel/</code> kept "for reference" although git history keeps them.</li></ul>""",
"""<ul><li>Delete code that only serves a past or hypothetical need; git remembers it.</li>
<li>When a feature is requested (e.g. Word import), build the minimum slice first, behind a toggle, and grow it PR by PR.</li>
<li>Add an extension point (R02's registry, R06's readers) when there are already several cases, not before.</li></ul>""",
"""<p>YAGNI is not a reason to skip tests, documentation or refactoring; those make the code cheaper to change, which is what lets YAGNI work. It is also not a reason to ignore known, near-certain needs: the contribution rules already plan for Word import, so shaping the import as a pipeline is justified.</p>""",
"""<ul><li>Is any part of this PR there "for later"? Who asked for it?</li>
<li>Is there code we could delete instead?</li></ul>""",
f'{rf("01-retire-python-parity.html","R01 Retire Python parity")}, {rf("11-repository-and-test-cleanup.html","R11 Repository cleanup")}'),
srcs=[("Martin Fowler – Yagni","https://www.martinfowler.com/bliki/Yagni.html")]))

# ------------------------------------------------ Simple design
P.append(dict(file="simple-design.html", title="Kent Beck's four rules of simple design",
group="Everyday",
short="Code is simple when it passes the tests, reveals its intention, has no duplication, and has the fewest elements, in that priority order.",
lead="A practical, ordered checklist that ties together testing, naming, DRY and YAGNI.",
body=std(
"""<p>Kent Beck formulated them in the late 1990s; Martin Fowler's summary lists them in priority order:</p>
<ol><li><strong>Passes the tests</strong> – it works, and we can tell.</li>
<li><strong>Reveals intention</strong> – a reader understands what it is for.</li>
<li><strong>No duplication</strong> – each piece of knowledge once (DRY).</li>
<li><strong>Fewest elements</strong> – nothing that does not serve the first three.</li></ol>""",
"""<p>The order resolves arguments in review. "This helper removes duplication but makes the code harder to read" → rule 2 beats rule 3, keep it readable. "This abstraction might be useful later" → rule 4, remove it.</p>""",
"""<ul><li><strong>Rule 1</strong>: strong tests (unit, contract, architecture, end-to-end paper scan) run in CI on every push.</li>
<li><strong>Rule 2</strong>: every file starts with a plain-language banner, and every export has TSDoc, enforced by a test.</li></ul>""",
"""<ul><li><strong>Rule 2</strong>: abbreviations (<code>t</code>, <code>g</code>, <code>lw</code>), Swedish/English mix in identifiers, magic numbers in the layout.</li>
<li><strong>Rule 3</strong>: row-type knowledge in two files; repeated error translations.</li>
<li><strong>Rule 4</strong>: Python compatibility helpers; the prototype in the repository.</li></ul>""",
"""<p>Use the four rules as the last step before opening a PR: run the tests; reread names; search for a second copy of what you added; delete what is not needed.</p>""",
"""<p>The rules are about the code as it is, not as it might become. Do not use rule 4 to remove tests or documentation; those serve rules 1 and 2.</p>""",
"""<ul><li>Tests pass and cover the change?</li><li>Names say what, not how?</li><li>No second copy of any knowledge?</li><li>Anything left that nothing needs?</li></ul>""",
f'{rf("01-retire-python-parity.html","R01")}, {rf("04-one-domain-language.html","R04")}, {rf("02-layout-engine-row-renderers.html","R02")}'),
srcs=[("Martin Fowler – Beck Design Rules","https://www.martinfowler.com/bliki/BeckDesignRules.html")]))

# ------------------------------------------------ Parse don't validate
P.append(dict(file="parse-dont-validate.html", title="Parse, don't validate",
group="Data and types",
short="Turn unchecked input into a type that can only hold valid data, once, at the boundary. Then the rest of the code never re-checks.",
lead="A principle from the typed functional-programming world that fits TypeScript very well.",
body=std(
"""<p>Alexis King (2019): a <em>validator</em> checks input and returns nothing useful (or a boolean), so later code must trust that the check happened. A <em>parser</em> checks input and returns a more precise type, so the knowledge that the data is valid is carried in the type. "Make illegal states unrepresentable" is the companion idea.</p>""",
"""<p>The program's inputs are messy: a hand-edited Excel workbook, PDFs signed by third-party software, phone photos. Parsing them once into precise types concentrates all the messy-input handling in a few files, and lets the rest of the code be simple and trust its data.</p>""",
"""<ul><li>The template index is typed (<code>TemplateEntry</code>, <code>FieldPlacement</code>) and the importer works with those types.</li>
<li><code>parseQrPayload</code> returns a typed value or <code>null</code>.</li>
<li>Adapters turn library output into typed port data (<code>SignatureFacts</code>, <code>TextRun</code>).</li></ul>""",
"""<ul><li>Definitions are <em>validated</em> (<code>validateForm</code> returns error strings) but stay <code>Record&lt;string, string&gt;</code>; the layout parses cells again with its own defaults.</li>
<li><code>validateForm</code> mutates its input (<code>r.typ = typ</code>) and the layout relies on that hidden step.</li>
<li><code>readTemplateIndex</code> casts <code>JSON.parse</code> output to <code>TemplateIndex</code> without checking it.</li>
<li><code>FileReport</code> allows impossible combinations (both <code>form</code> and <code>paperPages</code>, <code>kind</code> as free text).</li></ul>""",
f"""{compare('''const errs = defs.forms.flatMap((f) => validateForm(f, defs.stip));
if (errs.length) throw new DefinitionError(...);
// later, deep in the layout:
const n = Math.trunc(num(r.rader, 3, where));''','''const parsed = parseDefinitions(sheets);
if (!parsed.ok) throw definitionErrors(parsed.problems);
// later: row is a TableRow, row.rows is a number
for (let i = 1; i <= row.rows; i++) { ... }''')}
<p>Use discriminated unions for results that have different shapes, and branded types (<code>FieldKey</code>) for strings that must have passed a check. For JSON from disk, a small hand-written parser (or a schema library such as Zod or Valibot inside an adapter) turns <code>unknown</code> into <code>TemplateIndex</code> with a friendly error.</p>""",
"""<p>Do not create a branded type for every string. Use them where a mistake is likely and costly (field keys, version codes), not for free text such as labels.</p>""",
"""<ul><li>Is untrusted input (workbook, JSON, PDF data) checked once and turned into a precise type?</li>
<li>Does any code re-check something the type already guarantees?</li>
<li>Can the new type represent a state that should be impossible?</li></ul>""",
f'{rf("03-typed-form-definitions.html","R03 Typed definitions")}, {rf("06-import-pipeline.html","R06 Import pipeline")}, {rf("08-errors-and-file-access.html","R08 Errors")}'),
srcs=[("Alexis King – Parse, don't validate (2019)","https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/"),
      ("TypeScript Handbook – Narrowing","https://www.typescriptlang.org/docs/handbook/2/narrowing.html")]))

# ------------------------------------------------ FCIS
P.append(dict(file="functional-core-imperative-shell.html", title="Functional core, imperative shell",
group="Architecture",
short="Keep decisions in pure functions (data in, data out); keep side effects (files, libraries, time) in a thin outer shell.",
lead="A design style that makes the most important code the easiest to test.",
body=std(
"""<p>Gary Bernhardt (2012 screencast <em>Functional Core, Imperative Shell</em>, and his talk <em>Boundaries</em>): put the logic that makes decisions into pure functions that only take values and return values. Put everything that touches the outside world (disk, network, clock, libraries with state) into a thin shell that calls the core. The core is easy to test with plain values and no fakes; the shell has few branches and is covered by a few integration tests.</p>""",
"""<p>The rules the committee depends on (is this signature valid? did every witness sign? is the personal number right? is this box ticked?) are decisions on data. If they are pure functions, a student can test a rule change with a one-line example.</p>""",
"""<ul><li><code>personnummerProblem</code>, <code>samePerson</code>, <code>checkRoles</code>, <code>signatureStatus</code>, <code>classifyPdfText</code>, <code>textInRect</code>, <code>inkRatio</code>, <code>summariseApplicant</code>, <code>mergeScannedPages</code> are all pure.</li>
<li>The layout engine produces data (<code>LayoutDocument</code>) and the renderer adapter does the drawing.</li></ul>""",
"""<ul><li><code>inspectFile</code> interleaves reading bytes, opening libraries and deciding, so its decisions can only be tested through fakes.</li>
<li><code>buildForms</code> mixes layout, hashing, file writes and index updates in one loop; a pure "plan the build" step (which files to write, which index entries) followed by an "execute" step would be easier to test and would also allow a dry run ("what would change?").</li></ul>""",
f"""{code('''// pure: decides everything, no I/O
export function planBuild(defs: Definitions, previous: TemplateIndex, deps: { metrics: TextMetrics; hash: (s: string) => string }): BuildPlan
// shell: does the I/O the plan describes
export async function buildForms(ports: BuildPorts, projectDir: string) {
  const defs = await loadDefinitions(ports, projectDir);
  const plan = planBuild(defs, await readIndex(ports, projectDir), ...);
  for (const f of plan.files) await writeUserFile(ports.fs, f.path, await ports.renderer.render(f.layout));
  await writeIndex(ports.fs, projectDir, plan.index);
}''')}""",
"""<p>Hashing is asynchronous through the <code>Hasher</code> port in this code base; a pure core can take precomputed values or a synchronous hash function. Do not contort the code to make everything pure; aim for "decisions are pure".</p>""",
"""<ul><li>Can the new rule be tested by calling a function with plain values?</li>
<li>Does a function both decide and do I/O? Could it be split into the two?</li></ul>""",
f'{rf("06-import-pipeline.html","R06 Import pipeline")}, {rf("07-structured-warnings.html","R07 Structured warnings")}'),
srcs=[("Gary Bernhardt – Functional Core, Imperative Shell (Destroy All Software)","https://www.destroyallsoftware.com/screencasts/catalog/functional-core-imperative-shell"),
      ("Gary Bernhardt – Boundaries (talk)","https://www.destroyallsoftware.com/talks/boundaries")]))

# ------------------------------------------------ Ubiquitous language
P.append(dict(file="ubiquitous-language.html", title="Ubiquitous language and intention-revealing names",
group="Data and types",
short="Use the same words for the same things in conversations, documents and code, and choose names that say what something is for.",
lead="From Domain-Driven Design: the vocabulary of the domain should be visible in the code.",
body=std(
"""<p>Eric Evans (<em>Domain-Driven Design</em>, 2003) describes a <em>ubiquitous language</em>: a shared, precise vocabulary used by developers and domain experts alike, and used in the code. When a word changes meaning in conversation, the code changes too.</p>
<p>Here there is a twist: the domain experts speak Swedish and the code is in English. The solution is a <strong>glossary</strong> that maps each Swedish domain word to one English code word, used consistently.</p>""",
"""<p>A maintainer should be able to hear the committee say "intygaren har inte signerat" and find <code>certifier</code> in the code, and read <code>certifierNotSigned</code> in a test and know exactly which situation it describes.</p>""",
"""<ul><li><code>docs/ARCHITECTURE.md</code> section 4 is already a glossary of technical words (port, adapter, flattened, version code …).</li>
<li>Port names are intention-revealing (<code>SignatureInspector</code>, <code>ScanRectifier</code>, <code>ReviewWorkbookStore</code>).</li></ul>""",
"""<ul><li>Domain words appear in both languages in code: <code>vittnen</code> and <code>nWitness</code>, <code>intygare</code> and <code>nCert</code>, <code>kraver</code>, <code>titel</code>, <code>byggd</code>.</li>
<li>Display strings double as identifiers (<code>"övrigt"</code>, <code>"OK"</code>, <code>"pappersblankett"</code>).</li>
<li>Abbreviations that hide meaning (<code>t</code>, <code>g</code>, <code>txt</code>, <code>lw</code>, <code>CW</code>, <code>gem</code>, <code>stip</code>).</li></ul>""",
f"""<table><tr><th>Committee says</th><th>Code says</th><th>Meaning</th></tr>
<tr><td>sökande</td><td>applicant</td><td>person applying</td></tr>
<tr><td>vittne</td><td>witness</td><td>person confirming the applicant's identity/answers by signing</td></tr>
<tr><td>intygare</td><td>certifier</td><td>person certifying facts, e.g. a supervisor</td></tr>
<tr><td>bilaga</td><td>attachment</td><td>any extra file (transcript, thesis …)</td></tr>
<tr><td>blankett</td><td>form</td><td>one of our PDFs</td></tr>
<tr><td>blankettversion / versionskod</td><td>versionCode</td><td>fingerprint of field positions</td></tr>
<tr><td>granskning</td><td>review status</td><td>the committee's decision column</td></tr></table>
{compare('''private t(text, extra?, where = "")
private g(key)
private txt(r, colKind)''','''private fillPlaceholders(text, extra?, where = "")
private sharedText(key)
private rowText(row, column: "label" | "choices" | "help")''')}""",
"""<p>Do not translate words the users see; the UI and workbook stay Swedish. Do not rename for the sake of it in a PR about something else; do renames as their own small PR so review stays easy.</p>""",
"""<ul><li>Does every new identifier use the glossary word?</li><li>Is any Swedish word used as an identifier rather than as display text?</li><li>Would the name make sense to someone who has not read the function body?</li></ul>""",
f'{rf("04-one-domain-language.html","R04 One domain language")}, {rf("07-structured-warnings.html","R07 Structured warnings")}'),
srcs=[("Martin Fowler – Ubiquitous Language","https://martinfowler.com/bliki/UbiquitousLanguage.html")]))

# ------------------------------------------------ Ports and adapters
P.append(dict(file="ports-and-adapters.html", title="Ports and adapters (hexagonal architecture)",
group="Architecture",
short="The application core talks to the outside world only through ports it defines; adapters connect specific technologies to those ports.",
lead="The architecture this code base already uses. This report explains it for newcomers and lists the rules that keep it healthy.",
body=std(
"""<p>Alistair Cockburn described it in 2005 as the <em>hexagonal architecture</em>: an application should be equally drivable by users, programs, tests or batch scripts, and developed and tested in isolation from its run-time devices and databases. The core defines <em>ports</em> (interfaces, in its own terms); <em>adapters</em> translate between a port and a specific technology. "Driving" adapters call the core (UI, CLI, tests); "driven" adapters are called by it (PDF, Excel, file system).</p>""",
"""<p>The owner's goal is that any library can be replaced when it breaks or changes licence. This pattern makes that a local change, and the project has already used it twice (switching the workbook reader to <code>read-excel-file</code>, and moving QR reading to zxing).</p>""",
"""<div class="layers">
<div><b>Driving side</b>: <code>ui/main.ts</code> (app window), <code>scripts/cli.ts</code> (command line), tests</div>
<div class="core"><b>Kernel</b>: use cases (<code>buildForms</code>, <code>importTerm</code>, <code>createProject</code>), rules, model, and 16 ports</div>
<div><b>Driven side</b>: 17 adapters, one library each (pdf-lib, pdf.js, PKI.js, ExcelJS, read-excel-file, OpenCV, zxing, Tauri fs …)</div>
<div><b>Composition roots</b>: <code>composition/tauri.ts</code>, <code>composition/node.ts</code></div></div>
<ul><li>Enforced by <code>test/architecture.test.ts</code>; every port has a contract test.</li></ul>""",
"""<ul><li>The UI imports the Tauri dialog plugin directly; a <code>FolderPicker</code> port would make the driving side technology-free too.</li>
<li>The driving side has no explicit "application API": the UI and CLI call kernel functions individually. A small <code>createApp(config)</code> facade (R09) would be the single entry point for UI, CLI and tests.</li></ul>""",
"""<p>Rules to keep (they are in <code>CLAUDE.md</code> and should move to the contributing guide too):</p>
<ol><li>The kernel imports nothing outside <code>src/kernel</code>.</li>
<li>One port per file, phrased in domain words.</li>
<li>One adapter folder per library; adapters never import each other.</li>
<li>Only composition roots create adapters.</li>
<li>Adapters report facts; the kernel decides.</li>
<li>Library quirks are fixed inside the adapter.</li>
<li>Every adapter passes its port's contract test.</li></ol>""",
"""<p>Not every helper needs a port. Pure computation that the kernel can do itself (wrapping text, the personal-number check) stays in the kernel. Ports are for capabilities that need a library, the platform, or the outside world.</p>""",
"""<ul><li>Does a new library come with a port, an adapter, a contract test and a line in each composition root?</li>
<li>Is the port described in what the kernel needs, not what the library offers?</li>
<li>Does the adapter contain any decisions that belong in the kernel?</li></ul>""",
f'{rf("09-use-cases-and-composition.html","R09 Composition")}, {rf("10-user-interface-structure.html","R10 UI structure")}, and <a href="dependency-inversion.html">Dependency inversion</a>'),
srcs=[("Alistair Cockburn – Hexagonal Architecture","https://alistaircockburn.com/Articles/Hexagonal-Architecture"),
      ("Hexagonal architecture (software) – Wikipedia","https://en.wikipedia.org/wiki/Hexagonal_architecture_(software)")]))

def build_index():
    groups = {}
    for p in P: groups.setdefault(p["group"], []).append(p)
    order = ["Foundations", "SOLID", "Architecture", "Data and types", "Everyday"]
    sections = ""
    for g in order:
        from extras import X
        from common import difficulty
        cards = "".join(f'<a class="fcard" href="{p["file"]}"><h3>{p["title"]}</h3><p>{p["short"]}</p><div class="meta">{difficulty(X[p["file"]]["level"], False)}</div></a>' for p in groups.get(g, []))
        sections += f"<h2>{g}</h2><div class=\"grid-cards\">{cards}</div>"
    body = f"""
<div class="callout note"><p>One report per principle we want to apply in Stipendieverktyg. Each explains the principle in plain language with its origin, shows where the code already follows it and where it does not (with file references), gives a before/after example from this code base, says when <em>not</em> to push it further, and ends with a short checklist reviewers can use on pull requests.</p></div>
<h2>How the principles relate</h2>
<p><strong>Separation of concerns</strong> is the root idea. <strong>SRP</strong> applies it to files and functions; <strong>ports and adapters</strong>, <strong>DIP</strong> and <strong>DI</strong> apply it to the boundary between our rules and the libraries we use; <strong>functional core, imperative shell</strong> applies it to decisions versus side effects. <strong>DRY</strong>, <strong>KISS</strong>, <strong>YAGNI</strong> and <strong>Beck's rules of simple design</strong> are everyday tie-breakers. <strong>Parse, don't validate</strong> and <strong>ubiquitous language</strong> are about making data and names say what they mean.</p>
<p>When principles pull in different directions (DRY says merge, KISS says keep separate), use Beck's priority order: working and tested first, then readable, then no duplication, then fewest elements.</p>
{sections}
<p>The concrete changes these principles lead to are in the <a href="../refactoring/index.html">refactoring reports</a>.</p>
"""
    page(f"{OUT}/index.html", "Coding principles", "The design principles we want Stipendieverktyg to follow, explained for a first-year computer science student, with examples from this code base.", body, '<a href="index.html">Coding principles</a> · <a href="../refactoring/index.html">Refactoring reports</a>', meta=[("Principles", str(len(P)))])

def build_all():
    for p in P:
        from extras import X
        e = X[p["file"]]
        page(f"{OUT}/{p['file']}", p["title"], p["lead"], p["body"], CR + p["title"], [("Group", p["group"])], p.get("srcs"),
             level=e["level"], eli5=e["eli5"], drawing=e["drawing"])
    build_index()
