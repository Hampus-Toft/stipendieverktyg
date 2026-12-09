from common import code, compare, page

import os
OUT = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", "..", "principles"))
CR = '<a href="index.html">Coding principles</a> / '
RF = "../refactoring/"
def rf(f, t): return f'<a href="{RF}{f}">{t}</a>'

P = []

def std(what, why, good, gaps, how, pitfalls, review, related):
    return f"""
<h2>What it says</h2>{what}
<h2>Why it matters for this project</h2>{why}
<h2>Where the code already follows it</h2>{good}
<h2>Where it does not, yet</h2>{gaps}
<h2>How to apply it here</h2>{how}
<h2>When not to push it further</h2>{pitfalls}
<h2>Checklist for reviewers</h2>{review}
<h2>Related refactoring reports</h2><p>{related}</p>
"""

# ------------------------------------------------ SoC
P.append(dict(file="separation-of-concerns.html", title="Separation of concerns (SoC)",
group="Foundations",
short="Deal with one aspect of a problem at a time, and keep the code for each aspect apart.",
lead="The oldest principle in this list and the one every other principle refines: think about one concern at a time, and arrange the code so that you can.",
body=std(
"""<p>Edsger Dijkstra introduced the phrase in 1974 (<em>On the role of scientific thought</em>, EWD447): when studying one aspect of a problem, such as its correctness, you deliberately set the other aspects, such as its efficiency, aside for the moment. In code, that becomes: <strong>each part of the program deals with one concern</strong>, and the boundaries between parts follow the boundaries between concerns.</p>
<p>Typical concerns in a desktop app: <em>what the rules are</em> (domain logic), <em>how data is stored</em> (files, Excel, PDF), <em>how the user sees it</em> (UI, wording, language), <em>how things are wired together</em> (configuration).</p>""",
"""<p>The program serves very different people: the committee (Swedish warnings and an Excel workbook), the nation's form editor (a definitions workbook), applicants (PDFs), and a future volunteer maintainer. When each audience's concern lives in its own place, a change for one audience cannot break another. A Swedish wording fix should never change a signature rule; a new PDF library should never change the review workbook.</p>""",
"""<ul><li><strong>Kernel vs. adapters</strong>: domain rules live in <code>src/kernel</code>, library code in <code>src/adapters</code>, and <code>test/architecture.test.ts</code> enforces the boundary.</li>
<li><strong>Facts vs. decisions</strong>: <code>PkijsSignatureInspector</code> reports <code>intact</code> and <code>coversWholeFile</code>; <code>kernel/import/signatures.ts</code> decides what counts as OK.</li>
<li><strong>Layout vs. drawing</strong>: the layout engine produces plain data (<code>LayoutDocument</code>), and only the renderer adapter knows pdf-lib.</li></ul>""",
"""<ul><li><strong>Rules and wording are mixed.</strong> Checks build Swedish sentences directly (<code>checks.ts</code>, <code>inspectFile.ts</code>, <code>scans.ts</code>), and some logic compares those sentences (<code>reviewBook.ts</code>: <code>f.note !== NOTE_PAPER_FORM</code>).</li>
<li><strong>Policy and mechanism are mixed.</strong> Generic import code knows specific field names such as <code>stip_goransson_sandviken_stud</code>.</li>
<li><strong>The UI mixes state, rendering and actions</strong> in one file (<code>ui/main.ts</code>).</li></ul>""",
f"""<p>Ask "who would ask for this to change?" for each line. If two lines in the same function would be changed by different people for different reasons, they belong apart.</p>
{compare('''// rule and wording in one place
if (sigs.length < expected)
  w.push(`${sigs.length} av ${expected} signaturer`);''','''// rule: kernel/checks/signers.ts
if (sigs.length < expected)
  warnings.push({ code: "signatureCount", found: sigs.length, expected });
// wording: messages/sv.ts
case "signatureCount": return `${w.found} av ${w.expected} signaturer`;''')}""",
"""<p>Separating everything into tiny layers can make a simple flow hard to follow. A use case such as <code>buildForms</code> legitimately coordinates several concerns; its job <em>is</em> the coordination. Separate concerns that change independently, not every line.</p>""",
"""<ul><li>Does this change mix a rule change with a wording or styling change? Could it be two PRs?</li>
<li>Does the kernel now know a specific field, file name or library?</li>
<li>Is any user-facing text compared or used as an identifier?</li></ul>""",
f'{rf("07-structured-warnings.html","R07 Structured warnings")}, {rf("05-form-semantics-in-the-workbook.html","R05 Form rules in the workbook")}, {rf("10-user-interface-structure.html","R10 UI structure")}, {rf("02-layout-engine-row-renderers.html","R02 Layout engine")}'),
srcs=[("E. W. Dijkstra – On the role of scientific thought (EWD447, 1974)","https://www.cs.utexas.edu/~EWD/transcriptions/EWD04xx/EWD447.html")]))

# ------------------------------------------------ SRP
P.append(dict(file="single-responsibility.html", title="Single responsibility principle (SRP)",
group="SOLID",
short="A module should have one reason to change: gather what changes together, separate what changes for different reasons.",
lead="The 'S' in SOLID. Often misread as 'a function should do one thing'; it is really about who asks for changes.",
body=std(
"""<p>Robert C. Martin's own clarification (2014): <em>"Gather together the things that change for the same reasons. Separate those things that change for different reasons."</em> In <em>Clean Architecture</em> he phrases it as "a module should be responsible to one, and only one, actor", where an actor is a group of people who request changes.</p>
<p>It is SoC applied at the level of a file, class or function.</p>""",
"""<p>When a file has one reason to change, a PR for that reason touches one file, which keeps PRs small and single-topic, as the project's contribution rules require. A maintainer looking for "where is the witness check?" finds exactly one place.</p>""",
"""<ul><li>Each port is its own file with one promise (<code>Hasher</code>, <code>Clock</code>, <code>QrCodeReader</code> …).</li>
<li><code>checks.ts</code> functions (<code>personnummerProblem</code>, <code>samePerson</code>) are small, pure and single-purpose.</li>
<li><code>wrap.ts</code> only wraps text.</li></ul>""",
"""<table><tr><th>File</th><th>Reasons it changes today</th></tr>
<tr><td><code>kernel/build/layoutEngine.ts</code> (672 lines)</td><td>page flow, each of 19 row types, footer design, scan marks, Python number kinds, field recording</td></tr>
<tr><td><code>kernel/import/inspectFile.ts</code></td><td>file classification, signature reading, three ways of reading answers, value checks, tick-based review flags</td></tr>
<tr><td><code>ui/main.ts</code></td><td>wiring, settings, rendering, event handling, error formatting</td></tr></table>""",
f"""<p>Split along the reasons, not along size. For the layout engine: one module for the page flow and one per row type, because "change how tables look" and "change how page breaks work" are different requests.</p>
{code('''kernel/layout/
  PageFlow.ts          // reason: how pages fill up
  rows/table.ts        // reason: how a table row looks
  rows/witnesses.ts    // reason: how the witness block looks
  footer.ts            // reason: what the footer shows''')}""",
"""<p>Do not split a 20-line function into five 4-line functions that are only ever called together; that spreads one reason over five places. If two pieces always change together, they are one responsibility.</p>""",
"""<ul><li>Can you describe the file's purpose in one sentence without "and"?</li>
<li>Would two different people (committee, form editor, maintainer) ask for changes to this file?</li>
<li>Did this PR have to touch an unrelated part of a large file?</li></ul>""",
f'{rf("02-layout-engine-row-renderers.html","R02 Layout engine")}, {rf("06-import-pipeline.html","R06 Import pipeline")}, {rf("10-user-interface-structure.html","R10 UI structure")}'),
srcs=[("Robert C. Martin – The Single Responsibility Principle (Clean Code blog, 2014)","https://blog.cleancoder.com/uncle-bob/2014/05/08/SingleReponsibilityPrinciple.html"),
      ("Single-responsibility principle – Wikipedia","https://en.wikipedia.org/wiki/Single-responsibility_principle")]))

# ------------------------------------------------ OCP
P.append(dict(file="open-closed.html", title="Open/closed principle (OCP)",
group="SOLID",
short="Add new behaviour by adding code, not by editing code that already works.",
lead="The 'O' in SOLID: software entities should be open for extension but closed for modification.",
body=std(
"""<p>Bertrand Meyer formulated it in 1988 (<em>Object-Oriented Software Construction</em>): a module should be <em>open</em> for extension (you can make it do more) and <em>closed</em> for modification (you do not have to edit its existing, tested source to do so). Today it is usually achieved with an interface plus a registry or list of implementations.</p>""",
"""<p>The features on the horizon are additions: new row types in the definitions workbook, new kinds of input (Word documents, HEIC photos), new checks, new attachment types. If each one can be a new file, it can be developed behind a feature toggle and reviewed alone, without risking what already works.</p>""",
"""<ul><li><strong>Ports</strong> are the textbook case: a new PDF library is a new adapter class; the kernel does not change.</li>
<li><code>DOC_TYPES</code> in <code>classify.ts</code> is a data table: a new attachment kind is a new line, not a new <code>if</code>.</li></ul>""",
"""<ul><li>A new row type means editing the 20-branch <code>if/else</code> in <code>FormLayout.build()</code>, the type sets in <code>validate.ts</code>, and the field-name rules in <code>validate.ts</code>.</li>
<li>A new input format means editing the middle of <code>inspectFile()</code>.</li>
<li>A new scholarship that needs special review means editing <code>tickWarnings()</code> in code.</li></ul>""",
f"""{compare('''// add "word" support = edit this function
if (IMAGE_EXTENSIONS.has(ext)) { ... }
if (ext !== ".pdf") { report.kind = KIND_OTHER_FILE; ... }
...''','''// add "word" support = add a file + one line
export const READERS: FileReader[] = [
  fillableFormReader, flattenedFormReader,
  scannedPdfReader, imageReader,
  ...(config.features.wordImport ? [wordFormReader] : []),
  attachmentReader, fallbackReader,
];''')}
<p>Note how OCP and feature toggles fit together: the toggle decides whether the new extension is in the list, and the existing readers are untouched either way.</p>""",
"""<p>Do not add an extension point before a second case exists. A plugin system for something that has one implementation is speculative generality (see YAGNI). The places proposed in the refactoring reports already have many cases (19 row types, 6 file kinds).</p>""",
"""<ul><li>Did adding this feature require editing a long conditional? Could it be a new entry in a table?</li>
<li>Is the new behaviour behind a toggle while it is incomplete?</li>
<li>Does the compiler catch a forgotten case (<code>satisfies Record&lt;…&gt;</code>, exhaustive <code>switch</code>)?</li></ul>""",
f'{rf("02-layout-engine-row-renderers.html","R02 Layout engine")}, {rf("06-import-pipeline.html","R06 Import pipeline")}, {rf("05-form-semantics-in-the-workbook.html","R05 Form rules in the workbook")}'),
srcs=[("Open–closed principle – Wikipedia","https://en.wikipedia.org/wiki/Open%E2%80%93closed_principle"),
      ("Refactoring.guru – Replace Conditional with Polymorphism","https://refactoring.guru/replace-conditional-with-polymorphism")]))

# ------------------------------------------------ LSP
P.append(dict(file="liskov-substitution.html", title="Liskov substitution principle (LSP)",
group="SOLID",
short="Anything that implements an interface must be usable wherever that interface is expected, without surprises.",
lead="The 'L' in SOLID. In this project it has a concrete form: the contract tests.",
body=std(
"""<p>Barbara Liskov (1987, later formalised with Jeannette Wing): if code works with a type, it must keep working when given any subtype. For interfaces in TypeScript: <strong>every implementation must keep the interface's whole promise</strong>, including the parts the type checker cannot see, such as "returns an empty list for an unsigned file" or "throws <code>FileBusyError</code> when Excel holds the file".</p>""",
"""<p>The whole point of ports and adapters is that adapters are swappable. Swapping only works if every adapter behaves the same in all the ways the kernel relies on. LSP is what makes "replace pdf-lib with another library" a safe one-line change.</p>""",
"""<ul><li><strong>Contract tests</strong> (<code>test/contracts/contracts.ts</code>): each port has one suite, and every adapter for that port must pass it (<code>test/adapters/contracts.test.ts</code>). That is LSP turned into executable checks.</li>
<li>Port documentation states behavioural rules in words, e.g. <code>FileSystem</code>: "throw <code>FileBusyError</code> when another program holds the file".</li>
<li>The in-memory fakes used by kernel tests (<code>test/kernel/fakes.ts</code>) are substitutes too.</li></ul>""",
"""<ul><li>The fakes in <code>fakes.ts</code> do not run the contract suites, so a fake can drift from the real behaviour (e.g. <code>MemoryFileSystem.mkdir</code> does nothing, and <code>exists</code> treats any prefix as a folder).</li>
<li>Some port promises are only in prose (e.g. "events in earliest-first order" for signatures) and not checked by a contract test.</li></ul>""",
f"""<p>Run the contract suites against the fakes as well:</p>
{code('''// test/adapters/contracts.test.ts
fileSystemContract("node", () => new NodeFileSystem(tmpDir()));
fileSystemContract("memory fake", () => new MemoryFileSystem());   // new line''')}
<p>And for each sentence in a port's TSDoc that starts with "always", "never" or "throws", make sure a contract test checks it.</p>""",
"""<p>LSP does not require adapters to be identical in performance or in error <em>messages</em> intended for developers; it is about the behaviour the caller relies on.</p>""",
"""<ul><li>Does a new adapter pass its port's contract suite?</li>
<li>Did this PR change a port's documented behaviour? Then the contract suite must change in the same PR.</li>
<li>Does a test fake behave like the real thing for what the test relies on?</li></ul>""",
f'{rf("09-use-cases-and-composition.html","R09 Composition")}, {rf("11-repository-and-test-cleanup.html","R11 Tests")}'),
srcs=[("Liskov substitution principle – Wikipedia","https://en.wikipedia.org/wiki/Liskov_substitution_principle")]))

# ------------------------------------------------ ISP
P.append(dict(file="interface-segregation.html", title="Interface segregation principle (ISP)",
group="SOLID",
short="No code should be forced to depend on methods it does not use. Prefer small, focused interfaces.",
lead="The 'I' in SOLID: many small interfaces beat one large one.",
body=std(
"""<p>Robert C. Martin (1996): <em>clients should not be forced to depend upon interfaces that they do not use.</em> When a function needs two capabilities, it should ask for those two, not for an object that offers twenty.</p>""",
"""<p>Small dependencies make code easier to test (fewer fakes), easier to read (the signature lists what the function can touch) and safer to change (changing an unused capability cannot break the function).</p>""",
"""<ul><li>Ports are already small and one-per-file: <code>Hasher</code> has one method, <code>Clock</code> one, <code>QrCodeReader</code> one.</li>
<li><code>loadDefinitions(ports: Pick&lt;BuildPorts, "fs" | "spreadsheet"&gt;, …)</code> asks for exactly two ports. That is the pattern to repeat.</li>
<li><code>ScanPorts</code> is a separate, optional bundle.</li></ul>""",
"""<ul><li><code>inspectFile(ports: ImportPorts, …)</code> receives the workbook store it never uses; <code>readScannedPage</code> gets <code>ScanPorts</code> but uses <code>images</code> only indirectly.</li>
<li><code>FileSystem</code> mixes byte and text reading/writing with folder listing. That is acceptable (one actor: storage) but worth watching if it grows (e.g. file watching, trash).</li></ul>""",
f"""{compare('''export async function inspectFile(
  ports: ImportPorts, ...)''','''export async function inspectFile(
  ports: Pick<ImportPorts, "fs" | "textInspector" | "fieldReader"
                         | "rasterizer" | "signatures" | "scans">, ...)''')}
<p>Rule of thumb: bundles (<code>BuildPorts</code>, <code>ImportPorts</code>) are for composition roots and use-case entry points; inner functions take <code>Pick</code>s or single ports.</p>""",
"""<p>Do not split a port into one-method interfaces when every user needs all of them; that only adds names. Split when there are real clients that need different subsets.</p>""",
"""<ul><li>Does this function's parameter type include ports it never calls?</li>
<li>Is a new port method needed by only one caller? Should it be a new port instead?</li></ul>""",
f'{rf("09-use-cases-and-composition.html","R09 Composition")}'),
srcs=[("Interface segregation principle – Wikipedia","https://en.wikipedia.org/wiki/Interface_segregation_principle")]))

# ------------------------------------------------ DIP
P.append(dict(file="dependency-inversion.html", title="Dependency inversion principle (DIP)",
group="SOLID",
short="High-level rules should not depend on low-level details; both depend on abstractions owned by the high-level side.",
lead="The 'D' in SOLID, and the principle this project's architecture is built on.",
body=std(
"""<p>Robert C. Martin: <em>High-level modules should not depend on low-level modules. Both should depend on abstractions. Abstractions should not depend on details. Details should depend on abstractions.</em></p>
<p>The important word is <strong>inversion</strong>: normally the business logic would import the PDF library. With DIP, the business logic defines an interface in its own words ("I need something that can draw this layout as a fillable PDF"), and the PDF code imports <em>that</em>. The arrow of dependency points from the detail to the rule.</p>""",
"""<p>The owner's stated requirement is that any dependency can be replaced if it breaks or changes licence. DIP is exactly the tool for that: the kernel owns the ports, and libraries are plugged in from outside.</p>""",
"""<div class="flow"><div class="box edge"><b>pdf-lib adapter</b>imports the port</div><div class="arrow">→</div><div class="box core"><b>PdfFormRenderer port</b>owned by the kernel, in kernel words</div><div class="arrow">←</div><div class="box"><b>buildForms</b>uses the port</div></div>
<ul><li>All 16 ports live in <code>src/kernel/ports</code> and are phrased in domain terms (<code>LayoutDocument</code>, <code>SignatureFacts</code>), not library terms.</li>
<li><code>test/architecture.test.ts</code> fails if the kernel imports any package. This is DIP enforced, which is rare and valuable.</li></ul>""",
"""<ul><li><code>ui/main.ts</code> imports <code>@tauri-apps/plugin-dialog</code> directly for the folder dialog, so the UI depends on Tauri. A small <code>FolderPicker</code> port would complete the picture.</li>
<li><code>ui/settings.ts</code> uses <code>localStorage</code> directly. Acceptable in the UI layer, but a <code>SettingsStore</code> port would make the settings testable and movable to a file.</li>
<li>Some port types leak a detail: <code>GrayImage</code> fixes 8-bit grayscale, which is fine; <code>PdfJs.ts</code> exports <code>CreateCanvas</code>/<code>GetDocument</code> types used by the composition roots, which is also fine because only roots see them.</li></ul>""",
f"""<p>When you need a new capability from a library:</p>
<ol><li>Write the port first, in the kernel's words, describing what the kernel needs (not what the library offers).</li>
<li>Write the contract test.</li>
<li>Write the adapter.</li>
<li>Wire it in the composition roots.</li></ol>
{code('''// kernel/ports/FolderPicker.ts – owned by the kernel/UI, no Tauri types
export interface FolderPicker {
  /** Asks the user for a folder. Returns null if they cancel. */
  pickFolder(title: string): Promise<string | null>;
}''')}""",
"""<p>Not every function call needs an interface. The kernel's own helpers (<code>wrapText</code>, <code>samePerson</code>) are called directly; inverting them would add indirection with no benefit. DIP is for the boundary between your rules and things you do not control.</p>""",
"""<ul><li>Does a kernel file import anything outside the kernel? (The architecture test should already fail.)</li>
<li>Is a new port described in domain words, or does it mirror the library's API?</li>
<li>Does the UI import a platform library that could sit behind a port?</li></ul>""",
f'{rf("09-use-cases-and-composition.html","R09 Composition")}, {rf("10-user-interface-structure.html","R10 UI structure")}, and the <a href="ports-and-adapters.html">Ports and adapters</a> report'),
srcs=[("Dependency inversion principle – Wikipedia","https://en.wikipedia.org/wiki/Dependency_inversion_principle"),
      ("Martin Fowler – DIP in the Wild","https://www.martinfowler.com/articles/dipInTheWild.html")]))
