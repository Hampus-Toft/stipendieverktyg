#!/usr/bin/env node
/**
 * Proposal report tooling for the write-proposal-report skill. No dependencies; needs Node 18 or newer.
 * Run it from the repository root. Pages go in proposals/ (or the folder given with --dir), on a
 * proposal branch that is never merged; the template stays in the skill, so every branch has it.
 *
 *   node .claude/skills/write-proposal-report/scripts/reports.mjs new <topic>/<name> [--dir proposals] [--slides] [--title "…"] [--lede "…"] [--difficulty 1-5]
 *       Create a page from the template, with the shared styles and scripts already filled in.
 *   node .claude/skills/write-proposal-report/scripts/reports.mjs sync [--dir proposals]
 *       Copy the current shared files (template/*.css, *.js) into every page that uses them.
 *   node .claude/skills/write-proposal-report/scripts/reports.mjs check [--dir proposals]
 *       Exit with code 1 if any page holds an out-of-date copy (use in CI or before a commit).
 *   node .claude/skills/write-proposal-report/scripts/reports.mjs list [--dir proposals]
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

const TEMPLATE = resolve(dirname(fileURLToPath(import.meta.url)), "..", "template");
let REPORTS = resolve(process.cwd(), "proposals");
const BLOCK = /<(style|script) data-shared="([\w.-]+)">[\s\S]*?<\/\1>/g;

/** Read a shared file from template/, failing with a clear message if it is missing. */
function shared(name) {
  const file = join(TEMPLATE, name);
  if (!existsSync(file)) throw new Error(`Unknown shared file "${name}" (expected ${relative(process.cwd(), file)})`);
  return readFileSync(file, "utf8").replace(/\s+$/, "");
}

/** Return the page with every data-shared block refreshed from template/. */
function refresh(html) {
  return html.replace(BLOCK, (_m, tag, name) => `<${tag} data-shared="${name}">\n${shared(name)}\n</${tag}>`);
}

/** All .html files under the pages folder, recursively (none if it does not exist yet). */
function pages(dir = REPORTS) {
  if (!existsSync(dir)) return [];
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
  // The templates hold copies of the shared files too, so keep them current as well.
  const templates = readdirSync(TEMPLATE).filter((n) => n.endsWith(".html")).map((n) => join(TEMPLATE, n));
  for (const file of [...templates, ...pages()]) {
    const html = readFileSync(file, "utf8");
    const next = refresh(html);
    if (next !== html) {
      stale.push(relative(process.cwd(), file));
      if (!checkOnly) writeFileSync(file, next);
    }
  }
  if (checkOnly && stale.length) {
    console.error(`Out of date with .claude/skills/write-proposal-report/template (run: node .claude/skills/write-proposal-report/scripts/reports.mjs sync):\n  ${stale.join("\n  ")}`);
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
  const dir = parseFlags(rest).dir;
  if (dir) REPORTS = resolve(process.cwd(), dir);
  if (command === "new") cmdNew(rest);
  else if (command === "sync") cmdSync(false);
  else if (command === "check") cmdSync(true);
  else if (command === "list") cmdList();
  else {
    console.log("Usage: node .claude/skills/write-proposal-report/scripts/reports.mjs <new|sync|check|list> (see the comment at the top of this file)");
    process.exit(command ? 1 : 0);
  }
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
