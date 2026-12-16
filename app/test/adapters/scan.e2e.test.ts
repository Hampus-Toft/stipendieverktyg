/**
 * # Paper copies, end to end - Test
 *
 * **What it checks:** build a form with scan marks, "print" it, tick boxes with a
 * simulated pen, "photograph" it badly (tilted, perspective, noise; also upside
 * down, and with a thumb covering one corner marker), then import. The ticks
 * must be read correctly and the form recognised from its QR code.
 */
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";
import ExcelJS from "exceljs";
import { buildForms } from "../../src/kernel/build/buildForms";
import { importTerm } from "../../src/kernel/import/importTerm";
import { templateId, type TemplateIndex } from "../../src/kernel/model/template";
import { msg } from "../../src/kernel/i18n/messages";
import { createNodeBuildPorts, createNodePorts } from "../../src/composition/node";
import { S, penCross, photograph } from "../support/paper";

const FIX = join(__dirname, "..", "fixtures");

describe("paper copies (scan marks)", () => {
  let dir: string;
  let index: TemplateIndex;
  let tid: string;
  const ticked = ["stip_andberg", "stip_gefle"];

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "scan-"));
    await copyFile(join(FIX, "blankettdefinitioner.xlsx"), join(dir, "blankettdefinitioner.xlsx"));
    const report = await buildForms(await createNodeBuildPorts(), dir);
    const built = report.built.find((f) => f.formId === "ansokan" && f.lang === "sv")!;
    tid = templateId(built.formId, built.lang, built.hash);
    index = JSON.parse(await readFile(join(dir, "mallar", "index.json"), "utf8"));
    const entry = index[tid];
    const ports = await createNodePorts();
    const pdf = new Uint8Array(await readFile(join(dir, "mallar", `${tid}.pdf`)));
    const r = await ports.rasterizer.open(pdf);
    const page = await r.renderPage(0, S);
    await r.close();
    for (const f of entry.fields) {
      if (f.page !== 0) continue;
      if (ticked.includes(f.name) || (f.name === "svensk_medborgare" && f.value === "ja") || (f.name === "termin" && f.value === "vt")) {
        penCross(page, f.rect, entry.scan!.pageHeight);
      }
    }
    const inbox = join(dir, "HT27", "inkommet");
    if (process.env.SCAN_DEBUG_DIR) {
      for (let seed = 1; seed <= 12; seed++) {
        await writeFile(join(process.env.SCAN_DEBUG_DIR, `foto-${seed}-up.jpg`), await photograph(page, { seed }));
        await writeFile(join(process.env.SCAN_DEBUG_DIR, `foto-${seed}-down.jpg`), await photograph(page, { seed, rotate180: true }));
      }
    }
    for (const [who, opts] of [["Papper_Rak", {}], ["Papper_UppNer", { rotate180: true }], ["Papper_Tumme", { coverCorner: true }]] as const) {
      await mkdir(join(inbox, who), { recursive: true });
      await writeFile(join(inbox, who, "foto.jpg"), await photograph(page, opts));
    }
  });

  it("records scan marks for every page in the template index", () => {
    const scan = index[tid].scan!;
    expect(scan.dictionary).toBe("DICT_4X4_50");
    expect(scan.markers.filter((m) => m.page === 0).map((m) => m.id)).toEqual([
      0,
      1,
      2,
      3,
    ]);
    expect(scan.markers).toHaveLength(4 * scan.pages);
  });

  it("reads ticks from photographed paper copies, including upside down and with a covered corner", async () => {
    const res = await importTerm(await createNodePorts(), { termDir: join(dir, "HT27"), projectDir: dir });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(res.workbookPath);
    const ws = wb.getWorksheet("ansokan")!;
    const header = (ws.getRow(1).values as string[]).slice(1);
    const rows = new Map<string, Record<string, string>>();
    ws.eachRow((row, n) => {
      if (n === 1) return;
      const v = (row.values as string[]).slice(1);
      rows.set(v[0], Object.fromEntries(header.map((h, i) => [h, v[i] ?? ""])));
    });
    expect([...rows.keys()].sort()).toEqual(["Papper_Rak", "Papper_Tumme", "Papper_UppNer"]);
    for (const [who, r] of rows) {
      for (const f of index[tid].fields.filter((x) => x.page === 0 && x.kind === "check")) {
        expect(r[f.name] ?? "", `${who} ${f.name}`).toBe(ticked.includes(f.name) ? "X" : "");
      }
      expect(r.svensk_medborgare, who).toBe("Ja");
      expect(r.termin, who).toBe("VT");
      expect(r.varningar, who).toContain("sida 2, 3 saknas i skanningen");
      expect(r.varningar, who).toContain("handskrivna textfält måste läsas av manuellt");
    }
    const summary = res.applicants.find((a) => a.folder === "Papper_UppNer")!;
    expect(summary.forms).toEqual([msg("import-workbook-text-formPaper", { form: "ansokan", lang: "sv" })]);
  });
});
