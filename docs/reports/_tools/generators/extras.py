"""Difficulty, plain-words box and diagram for every page, keyed by file name."""
from common import diagram as D

X = {}
def add(f, level, eli5, *d): X[f] = dict(level=level, eli5=eli5, drawing=D("d_" + f.split(".")[0].replace("-", "_"), *d) if d else None)

# ======================= refactoring =======================
add("01-retire-python-parity.html", 3,
"Imagine copying your grandmother's cake recipe and promising that every cake will weigh exactly what hers did, to the gram, forever. Soon you are studying how she rounded numbers instead of baking. Once nobody needs the cakes to match hers, you can write the recipe in your own clear words. The Python tool is the grandmother; <code>PyNum</code> is the rounding study.",
"Version code: today versus proposed",
"Today the layout passes through Python-imitation helpers before hashing, and parity tests compare with the Python tool. Proposed: plain numbers go into one small versionCode function, checked by golden-file tests.",
[("h1",0,0,"head","Today",""),("h2",1,0,"head","Proposed",""),
 ("l1",0,1,"core","Layout engine","numbers tagged int or float"),("l2",1,1,"core","Layout engine","plain numbers"),
 ("p1",0,2,"gone","pyRound2 + pyDumps","imitate Python's JSON"),("v2",1,2,"new","versionCode()","canonical JSON, scheme 2"),
 ("s1",0,3,"gone","SHA-1, 6 characters",""),("s2",1,3,"new","SHA-256, 8 characters",""),
 ("t1",0,4,"gone","Parity tests","need the Python tool"),("t2",1,4,"new","Golden + layout tests","owned by this app")],
[("l1","p1","",""),("p1","s1","",""),("l2","v2","",""),("v2","s2","",""),("s1","t1","bad",""),("s2","t2","","checked by")],
"Figure 1. The fingerprint keeps its job (change when any field moves) but loses every rule that only existed to copy Python.")

add("02-layout-engine-row-renderers.html", 4,
"Today one cook makes every dish <em>and</em> decides where each plate goes on the table. We give each dish its own small recipe card (a row renderer), let one head waiter (<code>PageFlow</code>) decide where plates go, and keep a menu (the registry) that says which card makes which dish. The validator reads the same menu, so the two can never disagree.",
"Layout engine split into a page flow, a registry and one renderer per row type",
"The 672-line FormLayout class is split. layoutForm loops over rows and asks the registry for each row's renderer. Renderers draw through PageFlow. Validation asks the same registry for field names.",
[("old",0,0,"gone","FormLayout","672 lines, 19 row types"),("drv",1,0,"core","layoutForm()","loops over the rows"),
 ("val",0,1,"core","Validation","asks for field names"),("reg",1,1,"new","Row registry","row type → renderer"),
 ("flow",0,2,"new","PageFlow","cursor, page breaks, footer"),("rows",1,2,"new","rows/*.ts","one small file per row type")],
[("old","drv","bad","split into"),("drv","reg","",""),("val","reg","",""),("reg","rows","",""),("rows","flow","","draws via")],
"Figure 1. Adding a row type becomes one new file in <code>rows/</code> plus one line in the registry.")

add("03-typed-form-definitions.html", 3,
"Think of a parcel office. Today every worker opens each parcel to check what is inside, and each one has their own idea of what to do with a missing label. We put one inspector at the door who checks everything once, writes a clear label, and sends back every faulty parcel with a note. After the door, everybody trusts the label.",
"Definitions: from loose cell text to typed rows",
"Today the workbook becomes rows of strings, validation only reports errors, and the layout re-reads cells. Proposed: one parser returns either typed RowDef data or a list of every problem.",
[("wb",0,0,"box","Workbook","blankettdefinitioner.xlsx"),("par",1,0,"new","parseDefinitions()","checks once, at the door"),
 ("raw",0,1,"gone","Record<string,string>","cell text by Swedish name"),("ok",1,1,"new","Typed RowDef","numbers, keys, options"),
 ("re",0,2,"gone","Layout re-reads cells","own defaults per call"),("err",1,2,"new","All problems","sheet + row, in Swedish")],
[("wb","raw","",""),("raw","re","bad",""),("wb","par","",""),("par","ok","","valid"),("ok","err","","or")],
"Figure 1. After the parser, no code needs to wonder whether a cell was a number.")

add("04-one-domain-language.html", 2,
"A restaurant kitchen can speak one language while the menu is in another, as long as there is one dictionary at the counter. Today some kitchen notes are written in the menu's language and some in abbreviations only the old chef understood. We write the kitchen notes in one language and keep the dictionary up to date.",
"English inside the code, Swedish at the edges, a glossary in between",
"Users see Swedish in the UI, warnings and Excel. The code uses English names. A glossary and a message catalogue translate between them. Mixed names such as vittnen, nCert, t and g go away.",
[("sv",0,0,"box","What users see","Swedish: UI, Excel, warnings"),("mix",1,0,"gone","Mixed names","vittnen, nCert, gem, t, g"),
 ("glo",0,1,"new","Glossary + catalogue","one Swedish word ↔ one English word"),
 ("en",0,2,"core","Code","witnesses, certifiers, sharedTexts")],
[("sv","glo","",""),("glo","en","",""),("mix","en","bad","renamed")],
"Figure 1. Translation happens in one place, so a better Swedish wording never changes program behaviour.")

add("05-form-semantics-in-the-workbook.html", 3,
"The program has a few sticky notes inside the code, such as 'the applicant's name is in the box called <code>namn</code>'. If the form editor renames the box, the note is wrong and nobody notices. We move the notes into the workbook, right next to the boxes they describe, so renaming a box and updating its note happen in the same place.",
"Field meanings move from code into the definitions workbook",
"Today import checks look for hardcoded field names. Proposed: the workbook gets a roll column and a review-flag column, the template index stores them, and the import checks find fields by role.",
[("h1",0,0,"head","Today",""),("h2",1,0,"head","Proposed",""),
 ("hard",0,1,"gone","Names in code","namn, vittne1_namn, stip_…"),("wb",1,1,"new","Workbook columns","roll, granska_om_ikryssad"),
 ("chk1",0,2,"core","Import checks",""),("idx",1,2,"new","Template index","stores each field's role"),
 ("chk2",1,3,"core","Import checks","find fields by role")],
[("hard","chk1","bad",""),("wb","idx","",""),("idx","chk2","","")],
"Figure 1. A new form or a renamed field needs only a workbook edit and a rebuild.")

add("06-import-pipeline.html", 4,
"Picture a post room where one person opens every envelope, reads it, checks it and files it. We turn it into a conveyor belt: one station decides what kind of envelope it is, then it goes to the specialist for that kind. Adding Word files later means hiring one more specialist, not retraining everybody.",
"Import as a pipeline of steps with one reader per file kind",
"The single inspectFile function is replaced by a pipeline: collect files, detect the kind, hand the file to the matching reader, check, summarise per applicant, write the workbook. A Word reader can be added later as one more reader.",
[("old",0,1,"gone","inspectFile()","one 200-line function"),
 ("col",1,0,"core","1. Collect","applicant folders"),("det",1,1,"new","2. Detect","what is this file?"),
 ("rd",1,2,"new","3. Readers","fillable, flattened, scan, image…"),("word",0,2,"new","Word reader","later, behind a toggle"),
 ("chk",1,3,"core","4–5. Check + summarise",""),("wr",1,4,"core","6. Write workbook","")],
[("col","det","",""),("det","rd","",""),("rd","chk","",""),("chk","wr","",""),("old","det","bad","split into"),("word","rd","","plugs in")],
"Figure 1. Each step has one job, and the reader list is where new file kinds plug in.")

add("07-structured-warnings.html", 2,
"Instead of every inspector writing their own note in Swedish, they tick a numbered box on a form, such as 'problem 12: witness 2 has not signed'. One translator turns the numbers into sentences. Change a sentence once and every note changes; tests check the numbers, which never change when the wording improves.",
"Warnings become data, wording lives in one catalogue",
"Checks return Warning objects with a code and a severity. One Swedish catalogue turns them into text for the workbook and the app window.",
[("chk",0,0,"core","Checks","signatures, personnummer…"),("old",1,0,"gone","Swedish sentences","written inside each check"),
 ("w",0,1,"new","Warning data","code + severity + details"),("sv",0,2,"new","sv.ts catalogue","code → Swedish sentence"),
 ("out",0,3,"core","Workbook + app window","colour by severity")],
[("chk","w","",""),("w","sv","",""),("sv","out","",""),("old","chk","bad","")],
"Figure 1. Rules and wording are reviewed separately, and the compiler insists every code has a sentence.")

add("08-errors-and-file-access.html", 2,
"Four doors in the house each had their own handwritten 'close Excel first' sign, all slightly different. We put one sign in the hallway that every door goes through. And when something unexpected breaks, we write it in a logbook instead of quietly sweeping it under the rug.",
"One helper for friendly file errors",
"Use cases read and write user files through readUserFile and writeUserFile, which turn a locked file into one friendly Swedish error. Unexpected errors go to a debug log.",
[("uc",0,0,"core","Use cases","build, import"),("dup",1,0,"gone","4 × try/catch","4 different sentences"),
 ("h",0,1,"new","readUserFile / writeUserFile","one friendly message"),("log",1,1,"new","Reporter.debug","keeps the technical cause"),
 ("fs",0,2,"core","FileSystem port","throws FileBusyError")],
[("uc","h","",""),("h","fs","",""),("dup","uc","bad",""),("h","log","","unexpected")],
"Figure 1. One place decides how a locked file is explained to the user.")

add("09-use-cases-and-composition.html", 3,
"When you pack for a trip, you do not bring the whole wardrobe to every room. Each function gets a small bag with exactly what it needs, a shared packing list avoids writing the same list twice, and the heavy suitcase (OpenCV) is only opened when someone actually needs it.",
"Shared wiring, a config object and smaller dependency bags",
"A shared adapter list feeds both composition roots. An AppConfig with feature toggles is injected into the use cases. Functions receive only the ports they use, and heavy adapters load on first use.",
[("sh",0,0,"new","composition/shared.ts","adapters used everywhere"),("cfg",1,0,"new","AppConfig","settings + feature toggles"),
 ("ta",0,1,"core","tauri.ts / node.ts","only what differs"),("lazy",1,1,"new","Lazy adapters","OpenCV, pdf.js, zxing"),
 ("uc",0,2,"core","Use cases","build, import"),("pick",1,2,"new","Small bags","Pick<…> per function")],
[("sh","ta","",""),("ta","uc","",""),("cfg","uc","",""),("lazy","ta","",""),("uc","pick","","pass on")],
"Figure 1. The wiring is written once, and each function's parameter list says exactly what it can touch.")

add("10-user-interface-structure.html", 2,
"Today the shop assistant also stocks the shelves, keeps the books and paints the window signs. We split the jobs: one list of what is in stock (state), one person serving customers (actions), and one painter who redraws the window from the stock list (views). The painter uses stencils (<code>h()</code>), so letters can never come out wrong.",
"The app window split into state, actions and views",
"ui/main.ts only starts the app. actions.ts calls the use cases and updates state.ts. Views turn state into page elements with the h() helper. The folder dialog sits behind a FolderPicker port.",
[("old",0,0,"gone","main.ts today","everything in one file"),("main",1,0,"core","main.ts","start-up only"),
 ("pick",0,1,"new","FolderPicker port","Tauri dialog behind it"),("act",1,1,"new","actions.ts","button → use case"),
 ("st",1,2,"new","state.ts","folder, job, last result"),
 ("h",0,3,"new","dom.ts h()","safe text, no innerHTML"),("v",1,3,"new","views/*.ts","state → page elements")],
[("old","main","bad","split into"),("main","act","",""),("act","pick","",""),("act","st","",""),("st","v","",""),("v","h","","")],
"Figure 1. Each file answers one question, and views can be tested without starting the app.")

add("11-repository-and-test-cleanup.html", 1,
"Clearing out the garage: the old car (the Python prototype) is safely kept in the photo album (git history), so it can go. Then the tools go on labelled shelves by job, instead of one drawer called 'util' where everything ends up.",
"Repository after the cleanup",
"The Python prototype and duplicated sample data are removed from the root. The kernel is grouped into feature folders such as definitions, layout, import, scan and checks.",
[("py",0,0,"gone","Python prototype","verktyg/, *.bat, LÄS MIG"),("app",1,0,"core","app/src/kernel/",""),
 ("dup",0,1,"gone","Copied samples","blanketter/, mallar/, exempel/"),("f1",1,1,"new","definitions/ + layout/","building forms"),
 ("util",0,2,"gone","util/","junk-drawer folder"),("f2",1,2,"new","import/ + scan/ + checks/","reading applications"),
 ("f3",1,3,"new","messages/ + project/","wording, file access")],
[("app","f1","",""),("f1","f2","",""),("f2","f3","",""),("util","f2","bad","moved")],
"Figure 1. A newcomer sees only the app, organised by what each folder is for.")

# ======================= principles =======================
add("separation-of-concerns.html", 1,
"A kitchen has stations: one chops, one cooks, one plates. If the plating station switches to new plates, the soup recipe does not change. In code, the rules, the storage and the wording are separate stations.",
"Separating a rule from its wording",
"Today a check writes a Swedish sentence in the same line as the rule. Separated: the rule produces data, the message catalogue produces the sentence.",
[("mix",0,0,"gone","Rule + sentence","one line does both"),("rule",1,0,"new","Rule","decides what is wrong"),
 ("msg",1,1,"new","Message catalogue","decides how to say it"),("ui",1,2,"core","Workbook / window","shows it")],
[("mix","rule","bad","split"),("rule","msg","",""),("msg","ui","","")],
"Figure 1. A wording fix and a rule fix now touch different files.")

add("single-responsibility.html", 2,
"A Swiss army knife is handy, but if the scissors break you send in the whole knife. Separate tools can be repaired one at a time, by different people, without risk to the others.",
"One big class becomes files with one reason to change each",
"The layout engine, which changes for many reasons, is split into a page flow, one file per row type and a footer.",
[("big",0,0,"gone","layoutEngine.ts","6 reasons to change"),("pf",1,0,"new","PageFlow.ts","how pages fill up"),
 ("tb",1,1,"new","rows/table.ts","how a table looks"),("wt",1,2,"new","rows/witnesses.ts","how witnesses look"),("ft",0,2,"new","footer.ts","what the footer shows")],
[("big","pf","bad",""),("pf","tb","",""),("tb","wt","","")],
"Figure 1. Each request from the committee maps to one file.")

add("open-closed.html", 3,
"A power strip: you add a new device by plugging it in, not by rewiring the wall. A list of readers or row renderers is the power strip.",
"Adding a reader without changing the others",
"The import keeps a list of readers. A new Word reader is added to the list behind a feature toggle; the existing readers are untouched.",
[("list",0,0,"core","READERS list",""),("a",0,1,"core","Fillable, flattened","existing readers"),
 ("b",0,2,"core","Scan, image, attachment","existing readers"),("w",1,1,"new","wordFormReader","new file, toggle on/off")],
[("list","a","",""),("a","b","",""),("w","list","","plugs in")],
"Figure 1. New behaviour arrives as a new file; tested code stays closed.")

add("liskov-substitution.html", 3,
"Any phone charger with the right plug must actually charge the phone, safely. The contract test is the shop that tests every charger, including the cheap test charger (the fake), before anyone relies on it.",
"Every implementation of a port passes the same contract",
"Real adapters and test fakes for the FileSystem port all run the same contract test, so any of them can be used where the port is expected.",
[("ct",1,0,"new","Contract test","same checks for all"),("p",1,1,"core","FileSystem port","the promise"),
 ("n",0,2,"core","NodeFileSystem",""),("t",1,2,"core","TauriFileSystem",""),("m",2,2,"new","Memory fake","now tested too")],
[("ct","p","","checks"),("n","p","",""),("t","p","",""),("m","p","","")],
"Figure 1. Passing the contract is what makes swapping safe.")

add("interface-segregation.html", 2,
"A recipe card should list the ingredients it uses, not the whole pantry. Then you know what to buy, and a missing jar of something unrelated never stops you cooking.",
"Passing a small bag instead of the whole pantry",
"inspectFile receives the whole ImportPorts bundle today. Proposed: it receives only the six ports it uses.",
[("big",0,0,"gone","ImportPorts","all 7 ports"),("small",1,0,"new","Pick<…>","the 6 it uses"),
 ("f",1,1,"core","inspectFile()",""),("test",0,1,"new","Test","passes only those fakes")],
[("big","f","bad",""),("small","f","",""),("test","f","","")],
"Figure 1. The parameter type documents what the function can touch.")

add("dependency-inversion.html", 3,
"A wall socket: the lamp does not care which power plant made the electricity. The house decides the shape of the socket, and every power company must deliver through that shape. The kernel decides the port; libraries plug into it.",
"The kernel owns the port; the library depends on it",
"Without inversion the kernel would import pdf-lib directly. With it, the kernel defines PdfFormRenderer and the pdf-lib adapter implements it.",
[("k",0,0,"core","Kernel","buildForms"),("lib",1,0,"gone","pdf-lib directly","not allowed"),
 ("p",0,1,"core","PdfFormRenderer port","kernel's own words"),("a",0,2,"core","pdf-lib adapter","implements the port")],
[("k","lib","bad",""),("k","p","","uses"),("a","p","","implements")],
"Figure 1. The arrows point towards the kernel's own interface, never towards a library.")

add("dependency-injection.html", 2,
"A chef receives ingredients from the kitchen manager instead of going to the shop. In a cooking class (the tests), the teacher hands over plastic ingredients, and the chef cooks exactly the same way.",
"Who creates the adapters, and who receives them",
"The composition root creates the real adapters and passes them into the use cases. Tests pass in-memory fakes into the same use cases.",
[("root",0,0,"core","Composition root","creates real adapters"),("test",1,0,"core","Tests","create fakes"),
 ("uc",0,1,"core","Use case","buildForms(ports, …)"),("cfg",1,1,"new","AppConfig","settings + toggles")],
[("root","uc","","passes"),("test","uc","","passes"),("cfg","uc","","")],
"Figure 1. The use case never creates its own tools, so anything can hand them in.")

add("dry.html", 1,
"If your phone number is written in five address books, changing number means five updates, and you will forget one. Write it once, and let the others look it up.",
"One list of row types instead of two",
"Today the list of row types lives in validate.ts and again in the layout engine. Proposed: one registry, read by validation, layout and documentation.",
[("v",0,0,"gone","validate.ts list",""),("l",0,1,"gone","layoutEngine if-chain",""),
 ("r",1,0,"new","Row registry","the one list"),("u",1,1,"core","Validation, layout, docs","read the registry")],
[("v","r","bad",""),("l","r","bad",""),("r","u","","")],
"Figure 1. One authoritative place, everything else derived.")

add("kiss.html", 1,
"Kelly Johnson's jets had to be repairable by an average mechanic, in a field, with basic tools. Our 'mechanic' is a student volunteer with a few hours per term.",
"Clever code replaced by plain code",
"Numbers tagged with Python int/float kinds are replaced by plain numbers.",
[("c",0,0,"gone","Clever","{ v: M + lw, int: lwInt }"),("s",1,0,"new","Plain","MARGIN + labelWidth")],
[("c","s","bad","")],
"Figure 1. Same result, nothing extra to learn.")

add("yagni.html", 1,
"Do not buy a trailer for a trip you might take one day; you pay for parking it every month. Code kept 'just in case' costs attention on every change.",
"What we carry versus what we need",
"The Python prototype, parity tests and compatibility code are carried today. The work that matters is what the committee needs this term.",
[("p",0,0,"gone","Python prototype","kept for reference"),("t",0,1,"gone","Parity tests","for a tool nobody runs"),
 ("n",1,0,"core","This term's needs","build, import, review")],
[],
"Figure 1. Git history keeps the old code; the working tree keeps only what is used.")

add("simple-design.html", 1,
"A checklist before you leave the house: does it work, could someone else understand it, did you write anything twice, and is there anything you could leave behind?",
"Beck's four rules in priority order",
"Passes the tests, then reveals intention, then no duplication, then fewest elements.",
[("1",0,0,"core","1. Passes the tests",""),("2",0,1,"core","2. Reveals intention",""),
 ("3",0,2,"core","3. No duplication",""),("4",0,3,"core","4. Fewest elements","")],
[("1","2","","then"),("2","3","","then"),("3","4","","then")],
"Figure 1. When two rules disagree, the higher one wins.", ("core",))

add("parse-dont-validate.html", 3,
"An airport checks your passport once at the gate and gives you a boarding pass. After that nobody asks for the passport again: the boarding pass proves the check happened. A parser is the gate; the typed result is the boarding pass.",
"Validating versus parsing",
"A validator says 'looks fine' but the data stays loose text. A parser turns messy input into typed data once, and the rest of the program trusts it.",
[("in",0,0,"box","Messy input","workbook, JSON, PDFs"),("v",1,0,"gone","Validator","returns OK, data still text"),
 ("p",0,1,"new","Parser","checks once"),("t",0,2,"new","Typed data","only valid states possible"),
 ("r",0,3,"core","Rest of the program","trusts the type")],
[("in","v","bad",""),("in","p","",""),("p","t","",""),("t","r","","")],
"Figure 1. Check at the door, then carry the proof in the type.")

add("functional-core-imperative-shell.html", 3,
"A calculator only does maths; you type the numbers in and write the answer down. Testing the calculator needs no pen and paper. The core is the calculator; the shell is the person with the pen.",
"Shell reads, core decides, shell writes",
"The shell reads files and talks to libraries, the core makes all decisions with plain values, and the shell writes the results.",
[("r",0,0,"box","Shell: read","files, PDFs, libraries"),("c",0,1,"core","Core: decide","pure functions, plain values"),
 ("w",0,2,"box","Shell: write","PDFs, workbook")],
[("r","c","","values"),("c","w","","plan")],
"Figure 1. The important decisions are tested with plain values, no fakes needed.", ("core",))

add("ubiquitous-language.html", 1,
"If the coach calls it 'the left back' and the team sheet says 'defender 3', someone will run to the wrong place. Everyone, and the code, should use the same names, with one translation table when languages differ.",
"Committee words and code words, linked by a glossary",
"The committee speaks Swedish, the code speaks English, and the glossary maps one word to one word.",
[("sv",0,0,"box","Committee","vittne, intygare, bilaga"),("g",0,1,"new","Glossary","one word ↔ one word"),
 ("en",0,2,"core","Code","witness, certifier, attachment")],
[("sv","g","",""),("g","en","","")],
"Figure 1. The glossary is the only place where translation happens.")

add("ports-and-adapters.html", 3,
"A games console: controllers plug into the front, the TV into the back. You can swap a controller or the TV without opening the console. The kernel is the console; the ports are its sockets.",
"Ports and adapters in Stipendieverktyg",
"Driving adapters (app window, command line, tests) call the kernel. The kernel uses ports. Driven adapters implement the ports with libraries such as pdf-lib, ExcelJS and OpenCV. Composition roots connect them.",
[("ui",0,0,"box","Drives it","app window, CLI, tests"),("root",1,0,"box","Composition roots","pick the adapters"),
 ("k",0,1,"core","Kernel + ports","rules, 16 ports"),
 ("a",0,2,"box","Driven adapters","pdf-lib, ExcelJS, OpenCV…")],
[("ui","k","","calls"),("a","k","","implements ports"),("root","a","","creates")],
"Figure 1. Everything points at the kernel; the kernel points at nothing outside itself.", ("core",))
