#!/usr/bin/env node
/**
 * Report tooling for docs/reports. No dependencies; needs Node 18 or newer.
 *
 *   node docs/reports/_tools/reports.mjs new <topic>/<name> [--slides] [--title "…"] [--lede "…"] [--difficulty 1-5]
 *       Create a page from the template, with the shared styles and scripts already filled in.
 *   node docs/reports/_tools/reports.mjs sync
 *       Copy the current shared files (_template/*.css, *.js) into every page that uses them.
 *   node docs/reports/_tools/reports.mjs check
 *       Exit with code 1 if any page holds an out-of-date copy (use in CI or before a commit).
 *   node docs/reports/_tools/reports.mjs list
 *       Show which pages use the template and which do not yet.
 *
 * How it works: every page stays one self-contained file (it must open offline and on a phone, even
 * when sent on its own), so the shared code is copied in, between tags that name their source:
 *   <style data-shared="template.css"> … </style>   <script data-shared="theme.js"> … </script>
 * `sync` replaces what is between those tags. Page-specific CSS goes in a separate <style> without
 * data-shared, so a sync never touches it.
 */
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const REPORTS = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TEMPLATE = join(REPORTS, "_template");
const BLOCK = /<(style|script) data-shared="([\w.-]+)">[\s\S]*?<\/\1>/g;

/** Read a shared file from _template, failing with a clear message if it is missing. */
function shared(name) {
  const file = join(TEMPLATE, name);
  if (!existsSync(file)) throw new Error(`Unknown shared file "${name}" (expected ${relative(process.cwd(), file)})`);
  return readFileSync(file, "utf8").replace(/\s+$/, "");
}

/** Return the page with every data-shared block refreshed from _template. */
function refresh(html) {
  return html.replace(BLOCK, (_m, tag, name) => `<${tag} data-shared="${name}">\n${shared(name)}\n</${tag}>`);
}

/** All .html files under docs/reports, recursively. */
function pages(dir = REPORTS) {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return entry === "node_modules" ? [] : pages(full);
    return entry.endsWith(".html") ? [full] : [];
  });
}

const escapeHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function parseFlags(args) {
  const flags = { _: [] };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--slides") flags.slides = true;
    else if (args[i].startsWith("--")) flags[args[i].slice(2)] = args[++i];
    else flags._.push(args[i]);
  }
  return flags;
}

function cmdNew(args) {
  const f = parseFlags(args);
  const target = f._[0];
  if (!target || !/^[\w-]+\/[\w-]+$/.test(target)) throw new Error('Give the page as <topic>/<name>, for example: new refactoring/12-split-importer');
  const out = join(REPORTS, `${target}.html`);
  if (existsSync(out)) throw new Error(`${relative(process.cwd(), out)} already exists`);
  let html = readFileSync(join(TEMPLATE, f.slides ? "slides-template.html" : "report-template.html"), "utf8");
  const title = f.title ?? target.split("/")[1].replace(/^\d+-/, "").replace(/-/g, " ");
  const level = f.difficulty === undefined ? null : Number(f.difficulty);
  if (level !== null && !(Number.isInteger(level) && level >= 1 && level <= 5)) throw new Error("--difficulty must be a whole number from 1 to 5");
  const today = new Date().toISOString().slice(0, 10);
  html = html
    .replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(title)} · Stipendieverktyg</title>`)
    .replace(/(<h1>)[^<]*(<\/h1>)/, `$1${escapeHtml(title)}$2`)
    .replace(/YYYY-MM-DD/g, today);
  if (f.lede) html = html.replace(/(<p class="lede">)[\s\S]*?(<\/p>)/, `$1${escapeHtml(f.lede)}$2`);
  if (level !== null) {
    html = html
      .replace(/data-level="\d"/g, `data-level="${level}"`)
      .replace(/aria-label="Difficulty \d of 5"/g, `aria-label="Difficulty ${level} of 5"`)
      .replace(/Difficulty \d\/5/g, `Difficulty ${level}/5`);
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, refresh(html));
  console.log(`Created ${relative(process.cwd(), out)}. Replace the example content, then check it at 375 px width.`);
}

function cmdSync(checkOnly) {
  const stale = [];
  for (const file of pages()) {
    const html = readFileSync(file, "utf8");
    const next = refresh(html);
    if (next !== html) {
      stale.push(relative(process.cwd(), file));
      if (!checkOnly) writeFileSync(file, next);
    }
  }
  if (checkOnly && stale.length) {
    console.error(`Out of date with docs/reports/_template (run: node docs/reports/_tools/reports.mjs sync):\n  ${stale.join("\n  ")}`);
    process.exit(1);
  }
  console.log(stale.length ? `Updated ${stale.length} page(s):\n  ${stale.join("\n  ")}` : "All pages are up to date.");
}

function cmdList() {
  for (const file of pages()) {
    const uses = [...readFileSync(file, "utf8").matchAll(BLOCK)].map((m) => m[2]);
    console.log(`${uses.length ? "template " : "LEGACY   "} ${relative(REPORTS, file).split(sep).join("/")}${uses.length ? "" : "  (not on the template yet)"}`);
  }
}

const [command, ...rest] = process.argv.slice(2);
try {
  if (command === "new") cmdNew(rest);
  else if (command === "sync") cmdSync(false);
  else if (command === "check") cmdSync(true);
  else if (command === "list") cmdList();
  else {
    console.log("Usage: node docs/reports/_tools/reports.mjs <new|sync|check|list> (see the comment at the top of this file)");
    process.exit(command ? 1 : 0);
  }
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
