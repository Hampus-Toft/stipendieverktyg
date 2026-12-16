/**
 * # Self-check page smoke test - Test script
 *
 * **What it does:** runs the *built* applicant self-check page
 * (`dist-selfcheck/`, from `npm run build:selfcheck`) in Chrome and checks
 * ADR 0011's rules on it:
 * - the page is no larger than {@link SIZE_BUDGET} (rule 10)
 * - every sample application in `test/fixtures/exempel/HT26/inkommet/` is
 *   checked in the page and is not called complete (rule 4)
 * - no request leaves the page's own folder, and nothing is sent anywhere
 *   (rule 2): every other address is blocked and counted
 * - no untranslated key is shown, and switching to English works
 *
 * **Why it exists:** it is the only test of the page's own wiring
 * (`composition/selfcheck.ts`): pdf.js with its bundled worker, PKI.js with
 * the browser's Web Crypto, and dropped files read through `FileList`.
 *
 * **Run:** `npm run build && npm run test:ui` (needs Google Chrome; set
 * `CHROME_PATH` if it is not at `/usr/bin/google-chrome`).
 *
 * @packageDocumentation
 */
import { createServer } from "node:http";
import { readdir, readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { KEY_PART } from "../src/kernel/i18n/messages";

const ROOT = resolve(import.meta.dirname, "..");
const DIST = join(ROOT, "dist-selfcheck");
const INBOX = join(ROOT, "test", "fixtures", "exempel", "HT26", "inkommet");
/**
 * Largest allowed size of the whole page, in bytes (ADR 0011, rule 10). Measured
 * at 2.67 MB when the page was added (pdf.js and its worker are 1.3 MB each);
 * the budget leaves room for small changes, not for a new large library.
 */
const SIZE_BUDGET = 3_200_000;
const MIME: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
};

/** Prints a failure and exits with an error code. */
function fail(msg: string): never {
  console.error("SELF-CHECK SMOKE TEST FAILED: " + msg);
  process.exit(1);
}

/** Total size of every file in a folder and its sub-folders. */
async function sizeOf(dir: string): Promise<number> {
  let total = 0;
  for (const e of await readdir(dir, { withFileTypes: true })) {
    total += e.isDirectory() ? await sizeOf(join(dir, e.name)) : (await stat(join(dir, e.name))).size;
  }
  return total;
}

/** Runs the whole scenario. */
async function main() {
  if (!existsSync(join(DIST, "selfcheck.html"))) fail("dist-selfcheck/ is missing - run `npm run build:selfcheck` first");
  const size = await sizeOf(DIST);
  if (size > SIZE_BUDGET) fail(`the page is ${size} bytes, over the budget of ${SIZE_BUDGET} (ADR 0011, rule 10)`);

  // ---- a static server for dist-selfcheck/, under a sub-folder as on the nation's website
  const server = createServer(async (req, res) => {
    const rel = decodeURIComponent((req.url ?? "/").split("?")[0]).replace(/^\/blanketter\//, "/");
    try {
      const body = await readFile(join(DIST, rel));
      res.writeHead(200, { "content-type": MIME[extname(rel)] ?? "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", headless: true });
  const context = await browser.newContext();
  const errors: string[] = [];
  const leaks: string[] = [];
  // Only the page's own files may be fetched, and only fetched: everything else is blocked and counted.
  await context.route("**/*", (route) => {
    const r = route.request();
    const own = r.url().startsWith(`${origin}/blanketter/`) || r.url().startsWith("blob:") || r.url().startsWith("data:");
    if (own && r.method() === "GET") return route.continue();
    leaks.push(`${r.method()} ${r.url()}`);
    return route.abort();
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto(`${origin}/blanketter/selfcheck.html`);

  // ---- every sample: checked, never complete, with a verdict and at least one point
  const folders = (await readdir(INBOX)).sort();
  for (const folder of folders) {
    const files = (await readdir(join(INBOX, folder))).map((n) => join(INBOX, folder, n));
    await page.setInputFiles("#files", files);
    try {
      await page.waitForSelector("#result .verdict, #result .error", { timeout: 60_000 });
    } catch {
      fail(`${folder}: no answer shown\n${await page.locator("#result").innerText()}\nerrors: ${errors.join("\n")}`);
    }
    if (await page.locator("#result .error").count()) fail(`${folder}: ${await page.locator("#result .error").innerText()}`);
    if (await page.locator("#result .verdict.complete").count()) fail(`${folder} has a known defect but was called complete`);
    if (!(await page.locator("#result li.problem, #result li.couldNotConfirm").count())) fail(`${folder}: no point to fix was listed`);
    await page.evaluate("document.getElementById('result').innerHTML = ''");
  }
  const berg = folders.indexOf("Berg_Erik");
  if (berg < 0) fail("sample Berg_Erik is missing");
  await page.setInputFiles("#files", (await readdir(join(INBOX, "Berg_Erik"))).map((n) => join(INBOX, "Berg_Erik", n)));
  await page.waitForSelector("#result .verdict");
  if (!(await page.locator("#result").innerText()).includes("1 av 3 signaturer")) fail("Berg_Erik: the missing signatures were not shown in Swedish");

  // ---- every text is translated, and the language can be switched to English
  const KEY = new RegExp(`\\b(?:selfcheck|settings|common|import)(?:-${KEY_PART}){3}\\b`, "g");
  const untranslated = (await page.locator("body").innerText()).match(KEY);
  if (untranslated) fail(`untranslated keys shown: ${untranslated.join(", ")}`);
  await page.selectOption("#language", "en");
  if (!(await page.locator("h1").innerText()).includes("Check your scholarship application")) fail("language switch did not apply");
  if (!(await page.locator("#result").innerText()).includes("Only 1 of 3 signatures")) fail("the answer was not shown again in English");

  if (leaks.length) fail("requests outside the page's own files (ADR 0011, rule 2):\n" + leaks.join("\n"));
  if (errors.length) fail("browser errors:\n" + errors.join("\n"));
  await browser.close();
  server.close();
  console.log(`Self-check smoke test passed: ${(size / 1e6).toFixed(2)} MB (budget ${(SIZE_BUDGET / 1e6).toFixed(1)} MB), `
    + `${folders.length} samples checked, none called complete, no request outside the page, English switch works.`);
}

main().catch((e) => fail(String(e?.stack ?? e)));
