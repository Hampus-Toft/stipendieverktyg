/**
 * # Architecture rules - Test
 *
 * **What it checks:** the dependency rules that keep libraries replaceable:
 * - the kernel (`src/kernel`) imports nothing outside the kernel: no
 *   libraries, no Node or Tauri APIs
 * - an adapter imports only the kernel's ports and model, its own library, and
 *   the shared helpers in `adapters/shared`; adapters never import each other
 * - only the composition roots (`src/composition`) pick concrete adapters, and
 *   there are exactly three: `tauri.ts` (app), `node.ts` (command line, tests)
 *   and `selfcheck.ts` (the applicant self-check page, ADR 0011)
 * - the self-check page leaves out the libraries for paper forms and the
 *   workbook (OpenCV, zxing, ExcelJS), so the page stays small
 *
 * If this test fails, a change has tied the program to a library in a place
 * where it should not be. Move the code behind a port instead.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import {
  join,
  relative,
  resolve,
  dirname,
  sep,
} from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(__dirname, "..", "src");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".ts") ? [p] : [];
  });
}

function imports(file: string): string[] {
  const src = readFileSync(file, "utf8");
  return [...src.matchAll(/(?:import|export)[^"']*?from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1] ?? m[2]);
}

const area = (abs: string) => relative(SRC, abs).split(sep);


describe("architecture", () => {
  it("kernel depends on nothing outside the kernel", () => {
    const bad: string[] = [];
    for (const f of files(join(SRC, "kernel"))) {
      for (const i of imports(f)) {
        if (!i.startsWith(".")) bad.push(`${relative(SRC, f)} imports package '${i}'`);
        else if (area(resolve(dirname(f), i))[0] !== "kernel") bad.push(`${relative(SRC, f)} imports ${i}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("adapters only use kernel ports/model and their own library", () => {
    const bad: string[] = [];
    for (const f of files(join(SRC, "adapters"))) {
      const own = area(f)[1];
      for (const i of imports(f)) {
        if (!i.startsWith(".")) continue; // third-party library: fine
        const target = area(resolve(dirname(f), i));
        if (target[0] === "kernel") {
          if (!["ports", "model"].includes(target[1])) bad.push(`${relative(SRC, f)} uses kernel internals ${i}`);
        } else if (target[0] === "adapters") {
          if (target[1] !== own && target[1] !== "shared") bad.push(`${relative(SRC, f)} imports adapter ${target[1]}`);
        } else {
          bad.push(`${relative(SRC, f)} imports ${i}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it("only the composition root and entry points import adapters", () => {
    const bad: string[] = [];
    for (const f of files(SRC)) {
      const a = area(f)[0];
      if (["adapters", "composition"].includes(a)) continue;
      for (const i of imports(f)) {
        if (i.startsWith(".") && area(resolve(dirname(f), i))[0] === "adapters") bad.push(`${relative(SRC, f)} imports ${i}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("has exactly three composition roots", () => {
    expect(files(join(SRC, "composition")).map((f) => relative(SRC, f).split(sep).join("/")).sort()).toEqual([
      "composition/node.ts",
      "composition/selfcheck.ts",
      "composition/tauri.ts",
    ]);
  });

  it("keeps paper-form and workbook libraries out of the self-check page", () => {
    const left = [
      "opencv",
      "zxing",
      "exceljs",
      "aruco-qrcode",
    ];
    const root = join(SRC, "composition", "selfcheck.ts");
    const bad = imports(root).filter((i) => {
      const target = i.startsWith(".") ? area(resolve(dirname(root), i)) : [];
      return left.some((l) => i.includes(l)) || (target[0] === "adapters" && left.includes(target[1]));
    });
    expect(bad).toEqual([]);
  });
});
