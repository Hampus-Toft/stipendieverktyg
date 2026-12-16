/**
 * # Review workbook language - Test
 *
 * **What it checks:** importing the sample term in English writes an English
 * workbook (sheets, columns, warnings), and a later import with the app set to
 * Swedish keeps writing that workbook in English. The committee's columns are
 * found by their header text, so switching languages must never add a second
 * set of columns or duplicate rows.
 */
import {
  copyFile,
  cp,
  mkdir,
  mkdtemp,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import {
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";
import { importTerm } from "../../src/kernel/import/importTerm";
import { buildForms } from "../../src/kernel/build/buildForms";
import { createNodeBuildPorts, createNodePorts } from "../../src/composition/node";

const FIX = join(__dirname, "..", "fixtures");

async function sheets(path: string): Promise<Record<string, string[][]>> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  const out: Record<string, string[][]> = {};
  for (const ws of wb.worksheets) {
    const rows: string[][] = [];
    ws.eachRow((row) => rows.push((row.values as unknown[]).slice(1).map((v) => (v === null || v === undefined ? "" : String(v)))));
    out[ws.name] = rows;
  }
  return out;
}

describe("review workbook language", () => {
  let termDir: string;
  let project: string;

  beforeAll(async () => {
    const dir = await mkdtemp(join(tmpdir(), "import-lang-"));
    await cp(join(FIX, "exempel"), join(dir, "exempel"), { recursive: true });
    project = join(dir, "project");
    // The sample applications were filled in on older versions of the forms. Their
    // entries come from an earlier mallar/index.json; building again must keep them.
    await mkdir(join(project, "mallar"), { recursive: true });
    await copyFile(join(FIX, "mallar", "index.json"), join(project, "mallar", "index.json"));
    await copyFile(join(FIX, "blankettdefinitioner.xlsx"), join(project, "blankettdefinitioner.xlsx"));
    await buildForms(await createNodeBuildPorts(), project);
    termDir = join(dir, "exempel", "HT26");
  });

  it("writes a new workbook in the chosen language and keeps it on re-import", async () => {
    const ports = await createNodePorts();
    const first = await importTerm(ports, { termDir, projectDir: project, language: "en" });
    const en = await sheets(first.workbookPath);
    expect(Object.keys(en)).toEqual(expect.arrayContaining(["Overview", "Attachments", "ansokan"]));
    expect(en.Overview[0]).toEqual([
      "folder",
      "review",
      "reviewed_by",
      "comment",
      "warnings",
      "forms",
      "attachments",
    ]);
    expect(en.Overview[1][1]).toBe("Not reviewed");
    expect(en.ansokan[0].slice(0, 7)).toEqual([
      "folder",
      "file",
      "language",
      "version",
      "signatures",
      "signed_by",
      "warnings",
    ]);
    expect(en.Overview.flat().join("\n")).toContain("witness 1 (");

    await importTerm(ports, { termDir, projectDir: project, language: "sv" });
    const again = await sheets(first.workbookPath);
    expect(Object.keys(again).sort()).toEqual(Object.keys(en).sort());
    for (const name of Object.keys(en)) {
      expect(again[name][0], name).toEqual(en[name][0]);
      expect(again[name].length, name).toBe(en[name].length);
    }
  });
});
