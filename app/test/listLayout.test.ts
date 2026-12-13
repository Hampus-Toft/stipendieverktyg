/**
 * # List layout - Test
 *
 * **What it checks:** lists are laid out so that adding an item later changes
 * one line only:
 *
 * 1. Every list written over several lines ends with a comma after its last item.
 * 2. A data list (array, object, import or export list, destructuring) with more
 *    than {@link MAX_ONE_LINE_ITEMS} items is written over several lines.
 * 3. In a data list written over several lines, every item starts on a line of
 *    its own: no two items share a line, and the first item does not share the
 *    line of the opening bracket.
 *
 * ```ts
 * const steps = [
 *   "read",
 *   "check",
 *   "write", // <- this comma is required
 * ];
 * ```
 *
 * It covers the code in `src`, `test` and `scripts`, the config files and
 * `tsconfig.json`: arrays, objects, function parameters and arguments, imports
 * and exports, generics, tuples, enums and destructuring. Members of interfaces
 * and type literals written over several lines must each end with `;`.
 * `Cargo.toml` arrays are checked here too; Rust code is checked by
 * `cargo fmt --check` in CI.
 *
 * Function arguments, parameters and generics may stay on one line at any length;
 * when they are split, rule 1 applies.
 *
 * A list on one line (`[1, 2, 3]`) needs no comma. The only multi-line list
 * that may end without one is a list whose last item is a rest item
 * (`...args`), because TypeScript forbids a comma there.
 *
 * **Why:** see ADR 0009 (`docs/explanation/decisions/0009-list-layout.md`).
 * The JSON files (translations, `package.json`, Tauri config) cannot have a
 * trailing comma, so they are not checked; translation keys are kept sorted
 * instead (`locales.test.ts`).
 *
 * Uses TypeScript 5's programming interface (installed as `typescript5`), because
 * the project's compiler, TypeScript 7, does not offer one yet.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import type * as TS from "typescript5";

const require = createRequire(import.meta.url);
const ts: typeof TS = require("typescript5");
const ROOT = join(__dirname, "..");
/** The most items a data list may have on one line. */
const MAX_ONE_LINE_ITEMS = 3;

function files(dir: string, ext: string[]): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p, ext) : ext.some((e) => p.endsWith(e)) ? [p] : [];
  });
}

/**
 * The comma-separated lists of a node: the lists where a trailing comma is allowed.
 * @param node - any node of the syntax tree
 * @returns the node's comma-separated lists (often none)
 */
function commaLists(node: TS.Node): TS.NodeArray<TS.Node>[] {
  const lists: (TS.NodeArray<TS.Node> | undefined)[] = [];
  if (ts.isArrayLiteralExpression(node)) lists.push(node.elements);
  if (ts.isObjectLiteralExpression(node)) lists.push(node.properties);
  if (ts.isCallExpression(node) || ts.isNewExpression(node)) lists.push(node.arguments, node.typeArguments);
  if (ts.isFunctionLike(node)) lists.push(node.parameters, node.typeParameters);
  if (ts.isClassLike(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) lists.push(node.typeParameters);
  if (ts.isTypeReferenceNode(node) || ts.isExpressionWithTypeArguments(node)) lists.push(node.typeArguments);
  if (ts.isNamedImports(node) || ts.isNamedExports(node)) lists.push(node.elements);
  if (ts.isObjectBindingPattern(node) || ts.isArrayBindingPattern(node)) lists.push(node.elements as TS.NodeArray<TS.Node>);
  if (ts.isEnumDeclaration(node)) lists.push(node.members);
  if (ts.isTupleTypeNode(node)) lists.push(node.elements);
  return lists.filter((l): l is TS.NodeArray<TS.Node> => !!l && l.length > 0);
}

/**
 * The items of a data list: the kinds of list that grow as items are added.
 * @param node - any node of the syntax tree
 * @returns the items, or `undefined` when the node is not a data list
 */
function dataListItems(node: TS.Node): TS.NodeArray<TS.Node> | undefined {
  if (ts.isArrayLiteralExpression(node) || ts.isNamedImports(node) || ts.isNamedExports(node)) return node.elements;
  if (ts.isObjectBindingPattern(node) || ts.isArrayBindingPattern(node)) return node.elements as TS.NodeArray<TS.Node>;
  if (ts.isObjectLiteralExpression(node)) return node.properties;
  return undefined;
}

/**
 * Finds the data lists that are too long for one line, or that share a line
 * between two items (or the opening bracket and the first item).
 * @param sf - a parsed file (TypeScript, JavaScript or JSON)
 * @returns one `line N` entry per problem, named by the line of the list's start
 */
function crowdedLists(sf: TS.SourceFile): string[] {
  const line = (pos: number) => sf.getLineAndCharacterOfPosition(pos).line;
  const problems: string[] = [];
  const visit = (node: TS.Node) => {
    const items = dataListItems(node);
    if (items && items.length > 0) {
      const open = line(node.getStart(sf));
      const starts = items.map((item) => line(item.getStart(sf)));
      const oneLine = open === line(node.end);
      const shared = new Set(starts).size < starts.length || starts[0] === open;
      if (oneLine ? items.length > MAX_ONE_LINE_ITEMS : shared) problems.push(`line ${open + 1}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return problems;
}

/** True when a list item is a rest item (`...rest`), after which TypeScript forbids a comma. */
function isRest(node: TS.Node): boolean {
  return (ts.isParameter(node) || ts.isBindingElement(node)) && !!node.dotDotDotToken;
}

/**
 * Finds the multi-line lists that miss their trailing comma or semicolon.
 * @param sf - a parsed file (TypeScript, JavaScript or JSON)
 * @returns one `line N` entry per problem, named by the line of the last item
 */
function missingCommas(sf: TS.SourceFile): string[] {
  const text = sf.text;
  const line = (pos: number) => sf.getLineAndCharacterOfPosition(pos).line;
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, text);
  const nextToken = (pos: number) => {
    scanner.resetTokenState(pos);
    scanner.scan();
    return scanner.getTokenStart();
  };
  const problems: string[] = [];
  const visit = (node: TS.Node) => {
    for (const list of commaLists(node)) {
      const last = list[list.length - 1];
      const close = nextToken(list.end);
      if (line(close) > line(last.end) && !list.hasTrailingComma && !isRest(last)) problems.push(`line ${line(last.end) + 1}`);
    }
    if (ts.isInterfaceDeclaration(node) || ts.isTypeLiteralNode(node)) {
      const last = node.members[node.members.length - 1];
      if (last && line(node.end) > line(last.end) && !/[;,]$/.test(last.getText(sf))) problems.push(`line ${line(last.end) + 1}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return problems;
}

/**
 * Finds the multi-line TOML arrays whose last item has no comma.
 * @param text - the TOML file's contents
 * @returns one `line N` entry per problem
 */
function missingTomlCommas(text: string): string[] {
  const lines = text.split("\n").map((l) => l.replace(/#.*$/, "").trimEnd());
  const problems: string[] = [];
  lines.forEach((l, i) => {
    if (!/^\s*\]/.test(l)) return;
    let prev = i - 1;
    while (prev >= 0 && lines[prev].trim() === "") prev--;
    if (prev >= 0 && !/[,[]$/.test(lines[prev])) problems.push(`line ${prev + 1}`);
  });
  return problems;
}

const SOURCES = [
  ...files(join(ROOT, "src"), [".ts"]),
  ...files(join(ROOT, "test"), [".ts"]).filter((f) => !f.includes(join("test", "fixtures"))),
  ...files(join(ROOT, "scripts"), [".ts", ".cjs", ".mjs"]),
  join(ROOT, "vite.config.ts"),
  join(ROOT, "vitest.config.ts"),
];

describe("list layout", () => {
  it("every multi-line list in the code ends with a comma", () => {
    const problems = SOURCES.flatMap((f) => {
      const sf = ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.Latest, true);
      return missingCommas(sf).map((p) => `${relative(ROOT, f)}: ${p}`);
    });
    expect(problems).toEqual([]);
  });

  it("every long data list in the code has one item per line", () => {
    const problems = SOURCES.flatMap((f) => {
      const sf = ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.Latest, true);
      return crowdedLists(sf).map((p) => `${relative(ROOT, f)}: ${p}`);
    });
    expect(problems).toEqual([]);
  });

  it("tsconfig.json follows the same rules", () => {
    const f = join(ROOT, "tsconfig.json");
    const sf = ts.parseJsonText(f, readFileSync(f, "utf8"));
    expect([...missingCommas(sf), ...crowdedLists(sf)]).toEqual([]);
  });

  it("every multi-line array in Cargo.toml ends with a comma", () => {
    expect(missingTomlCommas(readFileSync(join(ROOT, "src-tauri", "Cargo.toml"), "utf8"))).toEqual([]);
  });

  it("finds missing commas and crowded lists", () => {
    const code = [
      "const a = [",
      "  1,",
      "  2",
      "];",
      "f(...[1], (",
      "  ...rest: number[]",
      ") => rest);",
      "interface I {",
      "  x: number",
      "}",
    ].join("\n");
    expect(missingCommas(ts.createSourceFile("x.ts", code, ts.ScriptTarget.Latest, true))).toEqual(["line 3", "line 9"]);
    const crowded = [
      "const a = [1, 2, 3];",
      "const b = { x: 1, y: 2, z: 3, w: 4 };",
      "const c = [{",
      "  x: 1,",
      "}];",
      "const d = [",
      "  1, 2,",
      "];",
      "f(1, 2, 3, 4, 5);",
    ].join("\n");
    expect(crowdedLists(ts.createSourceFile("y.ts", crowded, ts.ScriptTarget.Latest, true))).toEqual(["line 2", "line 3", "line 6"]);
    expect(missingTomlCommas("a = [\n  1,\n  2\n]\nb = [1, 2]\n")).toEqual(["line 3"]);
  });
});
