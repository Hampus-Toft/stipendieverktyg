/**
 * # Documentation rules - Test
 *
 * **What it checks:** that the documentation cannot quietly rot:
 * 1. every source file in `src/` starts with a banner (`# Name - Kind`) and is
 *    marked `@packageDocumentation`
 * 2. every exported function, class, interface, type and constant, every public
 *    method, and every interface member has a documentation comment, i.e. the
 *    text editors show when hovering its name
 *
 * Uses TypeScript 5's programming interface (installed as `typescript5`), because
 * the project's compiler, TypeScript 7, does not offer one yet.
 */
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import type * as TS from "typescript5";

const require = createRequire(import.meta.url);
const ts: typeof TS = require("typescript5");
const ROOT = join(__dirname, "..");

function program() {
  const cfg = ts.getParsedCommandLineOfConfigFile(join(ROOT, "tsconfig.json"), {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: () => {},
  })!;
  const files = cfg.fileNames.filter((f) => f.includes("/src/") && !f.endsWith(".d.ts"));
  return { files, program: ts.createProgram(files, cfg.options) };
}

describe("documentation", () => {
  const { files, program: prog } = program();

  it("every source file has a banner", () => {
    const missing = files.filter((f) => {
      const src = readFileSync(f, "utf8");
      return !/^\/\*\*\n \* # .+ - .+/.test(src) || !src.includes("@packageDocumentation");
    });
    expect(missing.map((f) => relative(ROOT, f))).toEqual([]);
  });

  it("every exported symbol has hover documentation", () => {
    const checker = prog.getTypeChecker();
    const has = (node: TS.NamedDeclaration) => {
      const sym = node.name && checker.getSymbolAtLocation(node.name);
      return !sym || ts.displayPartsToString(sym.getDocumentationComment(checker)).trim().length > 0;
    };
    const missing: string[] = [];
    for (const sf of prog.getSourceFiles()) {
      if (!files.includes(sf.fileName)) continue;
      const rel = relative(ROOT, sf.fileName);
      const visit = (node: TS.Node) => {
        const exported = (ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
        if (exported && (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) && node.name) {
          if (!has(node)) missing.push(`${rel}: ${node.name.text}`);
          const members: readonly TS.NamedDeclaration[] = ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node) ? node.members : [];
          for (const m of members) {
            const isPrivate = ts.canHaveModifiers(m) && ts.getModifiers(m)?.some((x) => x.kind === ts.SyntaxKind.PrivateKeyword);
            const relevant = ts.isInterfaceDeclaration(node) ? !!m.name : (ts.isMethodDeclaration(m) || ts.isGetAccessor(m)) && !isPrivate;
            if (relevant && !has(m)) missing.push(`${rel}: ${node.name.text}.${m.name!.getText()}`);
          }
        }
        if (exported && ts.isVariableStatement(node)) {
          for (const d of node.declarationList.declarations) if (!has(d)) missing.push(`${rel}: ${d.name.getText()}`);
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }
    expect(missing).toEqual([]);
  });
});
