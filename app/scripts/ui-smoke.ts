/**
 * # UI smoke test - Test script
 *
 * **What it does:** runs the *built* app window (`dist/`) in Chrome and clicks
 * through it on real sample data: create a project, build all forms, then
 * import a term that includes a photographed paper form. The Tauri bridge (how
 * the window reaches files) is replaced by a stand-in that uses a temporary folder.
 * Finally it checks that no untranslated key is shown, that switching the
 * language to English works, and that the form designer's tab (on by default)
 * goes away when its feature toggle is switched off, lists the forms,
 * previews them, redraws the preview when a row is changed, and adds,
 * duplicates, moves and removes rows with undo and redo, and edits a form's
 * settings and the scholarship and shared-text lists, saves them to
 * `blanketter.json` and builds from it.
 *
 * **Why it exists:** it is the only test of the app's own wiring
 * (`composition/tauri.ts`): the browser picture decoder, pdf.js with its
 * background worker, zxing's bundled WebAssembly and the lazily loaded OpenCV.
 *
 * **Run:** `npm run build && npm run test:ui` (needs Google Chrome; set
 * `CHROME_PATH` if it is not at `/usr/bin/google-chrome`).
 *
 * @packageDocumentation
 */
import { createServer } from "node:http";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  stat,
  writeFile,
} from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { createNodeImportPorts } from "../src/composition/node";
import { KEY_PART } from "../src/kernel/i18n/messages";
import { S, penCross, photograph } from "../test/support/paper";

const ROOT = resolve(import.meta.dirname, "..");
const DIST = join(ROOT, "dist");
const FIX = join(ROOT, "test", "fixtures");
const MIME: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".xlsx": "application/octet-stream",
  ".png": "image/png",
};

/** Prints a failure and exits with an error code. */
function fail(msg: string): never {
  console.error("UI SMOKE TEST FAILED: " + msg);
  process.exit(1);
}

/** Runs the whole scenario. */
async function main() {
  if (!existsSync(join(DIST, "index.html"))) fail("dist/ is missing - run `npm run build` first");

  // ---- a static server for dist/
  const server = createServer(async (req, res) => {
    const path = join(DIST, decodeURIComponent((req.url ?? "/").split("?")[0]).replace(/^\/$/, "/index.html"));
    try {
      const body = await readFile(path);
      res.writeHead(200, { "content-type": MIME[extname(path)] ?? "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;

  // ---- working folders: an empty project folder and a term folder with samples + one paper photo
  const work = await mkdtemp(join(tmpdir(), "ui-smoke-"));
  const project = join(work, "projekt");
  const term = join(work, "HT26");
  await mkdir(project);
  await cp(join(FIX, "exempel", "HT26"), term, { recursive: true });

  // ---- the Tauri bridge stand-in: fs and dialog commands served from disk
  const dialogAnswers: string[] = [];
  const bridge = async (cmd: string, args: Record<string, unknown>, path: string | null, body: number[] | null) => {
    const p = (args.path as string) ?? path!;
    switch (cmd) {
      case "plugin:dialog|open": return dialogAnswers.shift() ?? null;
      case "plugin:fs|exists": return stat(p).then(() => true, () => false);
      case "plugin:fs|mkdir": await mkdir(p, { recursive: true }); return null;
      case "plugin:fs|read_dir": return (await readdir(p, { withFileTypes: true })).map((e) => ({
        name: e.name,
        isDirectory: e.isDirectory(),
        isFile: e.isFile(),
        isSymlink: false,
      }));
      case "plugin:fs|read_file":
      case "plugin:fs|read_text_file": return [...(await readFile(p))];
      case "plugin:fs|write_file":
      case "plugin:fs|write_text_file": await writeFile(p, Uint8Array.from(body!)); return null;
      default: throw new Error(`unexpected Tauri command ${cmd}`);
    }
  };

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", headless: true });
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) errors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.exposeFunction("__bridge", bridge);
  // Passed as a string: the TypeScript runner would otherwise inject helpers that do not exist in the browser.
  await page.addInitScript(`
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
      transformCallback: () => 0,
      invoke: async (cmd, args, options) => {
        const isBody = args instanceof Uint8Array;
        const path = options && options.headers && options.headers.path ? decodeURIComponent(options.headers.path) : null;
        return window.__bridge(cmd, isBody ? {} : args, path, isBody ? Array.from(args) : null);
      },
    };
  `);

  /** Wait for an element; on timeout, report what the page shows instead. */
  const waitFor = async (selector: string, resultBox: string, timeout: number) => {
    try {
      await page.waitForSelector(selector, { timeout });
    } catch {
      const shown = await page.locator(resultBox).innerText().catch(() => "?");
      const log = await page.locator("#log").innerText().catch(() => "?");
      fail(`timed out waiting for ${selector}\nresult: ${shown}\nlog: ${log}\nerrors: ${errors.join("\n")}`);
    }
  };

  await page.goto(`http://127.0.0.1:${port}/`);

  // 0. the form designer is on by default: the tabs are shown, with the main view first
  if (!(await page.locator("#tabs").isVisible())) fail("tabs missing although the form designer is on by default");
  if (await page.locator("#forms-view").isVisible()) fail("forms view shown before the Forms tab was chosen");

  // 1. create a project from the bundled template
  dialogAnswers.push(project);
  await page.click("#create-project");
  await waitFor("#build-result p code", "#build-result", 30_000);
  if (!(await readFile(join(project, "blanketter.json"), "utf8").catch(() => "")).includes("schemaVersion")) fail("creating a project did not write blanketter.json");

  // 2. build the forms. The sample applications were filled in on older versions
  // of the forms, so the project starts with those versions' mallar/index.json entries.
  const oldIndex = JSON.parse(await readFile(join(FIX, "mallar", "index.json"), "utf8"));
  await mkdir(join(project, "mallar"), { recursive: true });
  await writeFile(join(project, "mallar", "index.json"), JSON.stringify(oldIndex, null, 1));
  await page.click("#build");
  await waitFor("#build-result table", "#build-result", 120_000);
  const built = await page.locator("#build-result tr").count();
  if (built !== 14) fail(`expected 14 built forms, got ${built}`);
  const index = JSON.parse(await readFile(join(project, "mallar", "index.json"), "utf8"));
  const newIds = Object.keys(index).filter((id) => !(id in oldIndex));
  if (newIds.length !== 14) fail(`expected 14 new versions in mallar/index.json, got ${newIds.length}`);
  if (Object.keys(oldIndex).some((id) => !(id in index))) fail("building removed an older version from mallar/index.json");
  const tid = newIds.find((id) => id.startsWith("ansokan-sv-"))!;

  // 3. add a photographed paper form, then import the term
  const ports = await createNodeImportPorts();
  const raster = await ports.rasterizer.open(new Uint8Array(await readFile(join(project, "mallar", `${tid}.pdf`))));
  const img = await raster.renderPage(0, S);
  await raster.close();
  const entry = index[tid];
  for (const f of entry.fields) if (f.page === 0 && (f.name === "stip_gefle" || (f.name === "termin" && f.value === "ht"))) penCross(img, f.rect, entry.scan.pageHeight);
  await mkdir(join(term, "inkommet", "Papper_Petra"));
  await writeFile(join(term, "inkommet", "Papper_Petra", "foto.jpg"), await photograph(img, { seed: 3 }));

  dialogAnswers.push(term);
  await page.click("#import");
  await waitFor("#import-result table", "#import-result", 300_000);
  const rows = await page.locator("#import-result tr").allInnerTexts();
  const paper = rows.find((r) => r.startsWith("Papper_Petra"));
  if (!paper?.includes("ansokan (sv, papper)")) fail(`paper form not recognised in the UI: ${paper}`);
  if (!rows.some((r) => r.startsWith("Berg_Erik") && r.includes("1 av 3 signaturer"))) fail("signature checks missing in the UI");
  if (!existsSync(join(term, "ansokningar.xlsx"))) fail("ansokningar.xlsx was not written");

  // 4. every text is translated, and the language can be switched to English
  const KEY = new RegExp(`\\b(?:project|build|import|scan|settings|design|common)(?:-${KEY_PART}){3}\\b`, "g");
  const untranslated = (await page.locator("body").innerText()).match(KEY);
  if (untranslated) fail(`untranslated keys shown: ${untranslated.join(", ")}`);
  await Promise.all([page.waitForEvent("load"), page.selectOption("#language", "en")]);
  const heading = await page.locator("#build-card h2").innerText();
  if (!heading.includes("Build forms")) fail(`language switch did not apply: ${heading}`);

  // 5. switching the form designer off hides the tabs, on again shows them; the Forms tab swaps the views
  await page.click("#experimental-card summary");
  await Promise.all([page.waitForEvent("load"), page.click("#feature-formDesigner")]);
  if (await page.locator("#tabs").isVisible()) fail("tabs shown after switching the form designer off");
  await page.click("#experimental-card summary");
  await Promise.all([page.waitForEvent("load"), page.click("#feature-formDesigner")]);
  if (!(await page.locator("#tabs").isVisible())) fail("tabs missing after switching the form designer on");
  await page.click("#tab-forms");
  if (!(await page.locator("#forms-view").isVisible()) || await page.locator("#main-view").isVisible()) fail("the Forms tab did not switch views");
  // 6. the Forms tab lists the project's forms and previews the first one; another form and English can be chosen
  await waitFor("#designer-pages canvas", "#designer-status", 60_000);
  const formCount = await page.locator("#designer-forms button").count();
  if (formCount !== 7) fail(`expected 7 forms in the Forms tab, got ${formCount}`);
  const firstInfo = await page.locator("#designer-info").innerText();
  await page.click('#designer-forms button[data-form="bevakning"]');
  await page.waitForFunction("document.querySelector('#designer-pages canvas')?.getAttribute('aria-label').endsWith('Bevakningsblankett')");
  // the window is in English by now, so the preview starts in English; Swedish gives the Swedish version code
  await page.selectOption("#designer-language", "sv");
  await page.waitForFunction("document.querySelector('#designer-info').innerText.includes('2440ec')");
  const previewInfo = await page.locator("#designer-info").innerText();
  // 7. a changed text shows in the row list; a changed row type moves the fields, so the preview gets a new version code
  await page.click("#designer-rows button[data-row='0']");
  await page.fill("#designer-row textarea[lang='sv']", "Ändrad rubrik");
  await page.selectOption("#designer-row select[data-property='type']", "heading");
  await page.waitForFunction("/[0-9a-f]{6}/.test(document.querySelector('#designer-info').innerText) && !document.querySelector('#designer-info').innerText.includes('2440ec')", undefined, { timeout: 30_000 });
  if (!(await page.locator("#designer-unsaved").isVisible())) fail("the note about unsaved changes is missing after an edit");
  const rowLabel = await page.locator("#designer-rows button[data-row='0'] .row-text").innerText();
  if (rowLabel !== "Ändrad rubrik") fail(`the row list did not follow the edit: ${rowLabel}`);
  const editedInfo = await page.locator("#designer-info").innerText();
  // 8. rows can be added (field name from the label), duplicated, moved and removed, and every step undone and redone
  const rowCount = () => page.locator("#designer-rows button").count();
  const keyOf = (row: number) => page.locator(`#designer-rows button[data-row='${row}'] code`).innerText();
  const before = await rowCount();
  await page.selectOption("#designer-new-type", "text");
  await page.click("#designer-add-row");
  await page.fill("#designer-row textarea[lang='sv']", "Hemort");
  if ((await rowCount()) !== before + 1 || (await keyOf(1)) !== "hemort") fail(`adding a row failed: ${await rowCount()} rows, key ${await keyOf(1)}`);
  await page.click("#designer-duplicate-row");
  if ((await keyOf(2)) !== "hemort_2") fail(`the duplicate got the field name ${await keyOf(2)}`);
  await page.click("#designer-move-up");
  if ((await keyOf(1)) !== "hemort_2") fail("moving the row up failed");
  await page.click("#designer-remove-row");
  if ((await rowCount()) !== before + 1) fail("removing the row failed");
  await page.click("#designer-undo");
  if ((await rowCount()) !== before + 2 || (await keyOf(1)) !== "hemort_2") fail("undo did not bring the removed row back");
  await page.click("#designer-undo");
  await page.click("#designer-undo");
  await page.click("#designer-undo");
  if ((await rowCount()) !== before + 1 || (await keyOf(1)) !== "falt") fail(`undo did not step back to the new, unnamed row: ${await keyOf(1)}`);
  await page.click("#designer-redo");
  if ((await keyOf(1)) !== "hemort") fail("redo did not bring the label back");
  await page.dragAndDrop("#designer-rows li[data-row='1'] .drag-handle", "#designer-rows li[data-row='3']");
  if ((await keyOf(3)) !== "hemort") fail("dragging the row to another place failed");
  await page.focus("#designer-rows button[data-row='3']");
  await page.keyboard.press("Alt+ArrowUp");
  if ((await keyOf(2)) !== "hemort") fail("Alt+Up did not move the row up");
  // 9. a form's settings and the shared lists can be edited, with problems shown on the item
  await page.click("#designer-settings summary");
  await page.fill("#designer-settings-body input[data-property='title']", "Bevakning, ändrad");
  if ((await page.locator("#designer-forms button[data-form='bevakning'] .form-title").innerText()) !== "Bevakning, ändrad") fail("the form list did not follow the new title");
  await page.click("#designer-lists button[data-list='scholarships']");
  if (!(await page.locator("#designer-list").isVisible()) || await page.locator("#designer-editor").isVisible()) fail("the scholarship list did not open");
  const scholarships = await page.locator(".list-item").count();
  await page.click("#designer-list-add");
  if ((await page.locator(".list-item").count()) !== scholarships + 1) fail("adding a scholarship failed");
  if (!(await page.locator(".list-item:last-child .item-problems li").count())) fail("a scholarship without a key shows no problem");
  await page.fill(".list-item:last-child input[data-property='key']", "nytt_stipendium");
  if (await page.locator(".list-item:last-child .item-problems li").count()) fail("the problem stayed after the key was written");
  await page.click("#designer-undo");
  await page.click("#designer-undo");
  if ((await page.locator(".list-item").count()) !== scholarships) fail("undo did not remove the new scholarship");
  await page.click("#designer-lists button[data-list='sharedTexts']");
  if (!(await page.locator(".list-item").count())) fail("the shared texts are not listed");
  await page.click("#designer-forms button[data-form='bevakning']");
  // 10. saving writes blanketter.json; reading again keeps the changes, and Build forms now uses the file
  await page.click("#designer-save");
  // The status names blanketter.json before saving too, so wait for the unsaved note to go instead.
  await page.waitForFunction("document.querySelector('#designer-unsaved').hidden", undefined, { timeout: 15_000 })
    .catch(() => fail("the unsaved note stayed after saving"));
  await page.click("#designer-reload");
  await waitFor("#designer-pages canvas", "#designer-status", 60_000);
  if (!(await page.locator("#designer-status").innerText()).includes("blanketter.json")) fail("reading again did not use blanketter.json");
  if ((await page.locator("#designer-forms button[data-form='bevakning'] .form-title").innerText()) !== "Bevakning, ändrad") fail("the saved title was lost");
  await page.click("#tab-main");
  await page.evaluate("document.querySelector('#build-result').innerHTML = ''");
  await page.click("#build");
  await waitFor("#build-result table", "#build-result", 120_000);
  const rebuilt = await page.locator("#build-result").innerText();
  if (rebuilt.includes("2440ec")) fail("Build forms did not use the saved blanketter.json");
  await page.click("#tab-forms");
  await page.click("#tab-main");
  if (!(await page.locator("#build-card").isVisible())) fail("the main tab did not switch back");

  const relevant = errors;
  if (relevant.length) fail("browser errors:\n" + relevant.join("\n"));

  await browser.close();
  server.close();
  console.log(`UI smoke test passed: 14 forms built, ${rows.length - 1} applicants imported (incl. a photographed paper form), English switch works, form designer toggle works.`);
  console.log(`Form designer previews: ansokan (first): ${firstInfo}; bevakning (sv): ${previewInfo}; after editing row 1: ${editedInfo}`);
}

main().catch((e) => fail(String(e?.stack ?? e)));
