/**
 * # Translations - Test
 *
 * **What it checks:** the translation catalogs (`src/locales/en.json`, the source
 * language, and `sv.json`):
 * - every key has the four-part format `<procedure>-<window>-<element>-<name>`,
 *   using only the parts listed below (extend the lists when a new place needs texts)
 * - `sv.json` has exactly the same keys as `en.json`, no empty texts, and each
 *   translation uses the same `{placeholders}`
 * - every key named in the code exists, and no key in the catalogs is unused
 * - the code is ASCII only: every file in `src`, `test` and `scripts` (except the
 *   catalogs and the test fixtures), and `index.html`. Write a letter such as
 *   o-umlaut as `\u00f6` in a string; in a comment, use plain English.
 *
 * Keys are found in the code as quoted strings ("..." or '...', outside
 * comments), so always write a key in full; never build one from pieces.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOGS } from "../src/locales/catalogs";
import { KEY_PATTERN, placeholdersOf } from "../src/kernel/i18n/messages";

const ROOT = join(__dirname, "..");
const PROCEDURES = ["project", "build", "import", "scan", "settings", "common"];
const WINDOWS = ["main", "dialog", "log", "workbook", "pdf", "cli"];
const ELEMENTS = ["heading", "label", "button", "text", "tooltip", "warning", "error", "column", "sheet", "option", "status"];

function files(dir: string, ext: string[]): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p, ext) : ext.some((e) => p.endsWith(e)) ? [p] : [];
  });
}

/** Every key the code names, with the files that name it. */
function keysInCode(): Map<string, string[]> {
  const sources = [...files(join(ROOT, "src"), [".ts"]), ...files(join(ROOT, "scripts"), [".ts"]), join(ROOT, "index.html")];
  const re = new RegExp(`["']((?:${PROCEDURES.join("|")})-[a-z][a-zA-Z0-9]*-[a-z][a-zA-Z0-9]*-[a-z][a-zA-Z0-9]*)["']`, "g");
  const found = new Map<string, string[]>();
  for (const f of sources) {
    const code = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const m of code.matchAll(re)) {
      found.set(m[1], [...(found.get(m[1]) ?? []), relative(ROOT, f)]);
    }
  }
  return found;
}

describe("source files", () => {
  it("contain only ASCII characters", () => {
    const sources = [
      ...files(join(ROOT, "src"), [".ts", ".css", ".html"]), // the catalogs are .json, so they are not included
      ...files(join(ROOT, "test"), [".ts"]).filter((f) => !f.includes(join("test", "fixtures"))),
      ...files(join(ROOT, "scripts"), [".ts", ".cjs", ".mjs"]),
      join(ROOT, "index.html"), join(ROOT, "vite.config.ts"), join(ROOT, "vitest.config.ts"),
    ];
    const bad: string[] = [];
    for (const f of sources) {
      readFileSync(f, "utf8").split("\n").forEach((line, i) => {
        const c = [...line].find((ch) => ch.charCodeAt(0) > 127);
        if (c) bad.push(`${relative(ROOT, f)}:${i + 1}: '${c}' (\\u${c.charCodeAt(0).toString(16).padStart(4, "0")})`);
      });
    }
    expect(bad).toEqual([]);
  });
});

describe("translations", () => {
  const en = CATALOGS.en;
  const sv = CATALOGS.sv;

  it("every key has the four-part format", () => {
    const bad = Object.keys(en).filter((k) => {
      const [p, w, e] = k.split("-");
      return !KEY_PATTERN.test(k) || !PROCEDURES.includes(p) || !WINDOWS.includes(w) || !ELEMENTS.includes(e);
    });
    expect(bad).toEqual([]);
  });

  it("Swedish has the same keys as English", () => {
    expect(Object.keys(sv).sort()).toEqual(Object.keys(en).sort());
  });

  it("every translation is filled in and keeps the placeholders", () => {
    const bad = Object.keys(en).filter((k) => !en[k] || !sv[k] || placeholdersOf(en[k]).join() !== placeholdersOf(sv[k] ?? "").join());
    expect(bad).toEqual([]);
  });

  it("every key used in the code exists", () => {
    const missing = [...keysInCode()].filter(([k]) => !(k in en)).map(([k, where]) => `${k} (${where.join(", ")})`);
    expect(missing).toEqual([]);
  });

  it("no key in the catalogs is unused", () => {
    const used = keysInCode();
    expect(Object.keys(en).filter((k) => !used.has(k))).toEqual([]);
  });
});
