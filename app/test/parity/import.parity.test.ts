/**
 * # Import parity with the Python tool - Test
 *
 * **What it checks:** importing the sample term (`test/fixtures/exempel/HT26`) gives
 * the same review workbook as the original Python tool: same sheets, same rows,
 * same answers, same warnings. The samples include signed and flattened forms,
 * a missing witness signature, a misspelled witness name, overflowing text, an
 * invalid personal number and an unsigned form.
 */
import { cp, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { beforeAll, describe, expect, it } from "vitest";
import { importTerm } from "../../src/kernel/import/importTerm";
import { createNodePorts } from "../../src/composition/node";

const FIX = join(__dirname, "..", "fixtures");
type Book = Record<string, string[][]>;

async function readBook(path: string): Promise<Book> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  const out: Book = {};
  for (const ws of wb.worksheets) {
    const rows: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals: string[] = [];
      for (let c = 1; c <= ws.columnCount; c++) {
        const v = row.getCell(c).value;
        vals.push(v === null || v === undefined ? "" : String(v));
      }
      while (vals.length && vals[vals.length - 1] === "") vals.pop();
      rows.push(vals);
    });
    out[ws.name] = rows;
  }
  return out;
}

const trimRow = (r: string[]) => { const x = [...r]; while (x.length && x[x.length - 1] === "") x.pop(); return x; };

describe("import parity with the Python prototype", () => {
  let ours: Book;
  let python: Book;

  beforeAll(async () => {
    const dir = await mkdtemp(join(tmpdir(), "import-"));
    await cp(join(FIX, "exempel"), join(dir, "exempel"), { recursive: true });
    const project = join(dir, "project");
    await cp(join(FIX, "reference"), join(project, "mallar"), { recursive: true });
    await cp(join(FIX, "reference", "python-index.json"), join(project, "mallar", "index.json"));
    const res = await importTerm(await createNodePorts(), { termDir: join(dir, "exempel", "HT26"), projectDir: project });
    ours = await readBook(res.workbookPath);
    python = JSON.parse(await readFile(join(FIX, "reference", "python-import.json"), "utf8"));
  });

  it("creates the same sheets", () => {
    expect(Object.keys(ours).sort()).toEqual(Object.keys(python).sort());
  });

  for (const sheet of ["\u00d6versikt", "Bilagor", "ansokan", "sjalvdeklaration", "bevakning"]) {
    it(`fills sheet ${sheet} like the Python tool`, () => {
      expect(ours[sheet].map(trimRow)).toEqual(python[sheet].map(trimRow));
    });
  }
});
