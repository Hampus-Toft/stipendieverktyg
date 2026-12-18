/**
 * # Translations - Test
 *
 * **What it checks:** the translation catalogs (`src/locales/en.json`, the source
 * language, and `sv.json`):
 * - every key has the four-part format `<procedure>-<window>-<element>-<name>`,
 *   using only the parts listed below (extend the lists when a new place needs texts)
 * - `sv.json` has exactly the same keys as `en.json`, no empty texts, and each
 *   translation uses the same `{placeholders}`
 * - both files list their keys in sorted order, so texts of the same procedure
 *   and window stay together, and a new key usually lands between two others
 *   (JSON allows no trailing comma, so a key added last also changes the line
 *   above it; ADR 0009)
 * - every key named in the code exists, and no key in the catalogs is unused
 *
 * How the files are saved (UTF-8) is checked in `encoding.test.ts`.
 *
 * Keys are found in the code as quoted strings ("..." or '...', outside
 * comments), so always write a key in full; never build one from pieces.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOGS } from "../src/locales/catalogs";
import { KEY_PART, KEY_PATTERN, placeholdersOf } from "../src/kernel/i18n/messages";

const ROOT = join(__dirname, "..");
const PROCEDURES = [
  "project",
  "build",
  "import",
  "scan",
  "settings",
  "selfcheck",
  "design",
  "common",
];
const WINDOWS = [
  "main",
  "dialog",
  "log",
  "workbook",
  "pdf",
  "cli",
  "page",
];
const ELEMENTS = [
  "heading",
  "label",
  "button",
  "text",
  "tooltip",
  "warning",
  "error",
  "column",
  "sheet",
  "option",
  "status",
  "tab",
];

function files(dir: string, ext: string[]): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p, ext) : ext.some((e) => p.endsWith(e)) ? [p] : [];
  });
}

/** Every key the code names, with the files that name it. */
function keysInCode(): Map<string, string[]> {
  const sources = [
    ...files(join(ROOT, "src"), [".ts"]),
    ...files(join(ROOT, "scripts"), [".ts"]),
    join(ROOT, "index.html"),
    join(ROOT, "selfcheck.html"),
  ];
  const re = new RegExp(`["']((?:${PROCEDURES.join("|")})(?:-${KEY_PART}){3})["']`, "g");
  const found = new Map<string, string[]>();
  for (const f of sources) {
    const code = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const m of code.matchAll(re)) {
      found.set(m[1], [...(found.get(m[1]) ?? []), relative(ROOT, f)]);
    }
  }
  return found;
}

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

  it("keys are in sorted order", () => {
    for (const catalog of [en, sv]) expect(Object.keys(catalog)).toEqual(Object.keys(catalog).sort());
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
