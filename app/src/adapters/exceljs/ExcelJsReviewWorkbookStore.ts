/**
 * # ExcelJsReviewWorkbookStore - Adapter for the `ReviewWorkbookStore` port
 *
 * **Library:** `exceljs` (MIT). It reads and writes `.xlsx` files, including
 * colours, frozen headings and drop-down lists.
 *
 * **What it does:** creates, opens, edits and saves the review workbook
 * `ansokningar.xlsx`. Opened workbooks are changed in place, so everything the
 * committee typed or formatted survives a re-import.
 *
 * **Good to know:** ExcelJS could not *read* the definitions workbook (it fails
 * on comments saved by some tools), which is why reading that workbook uses a
 * different library (`read-excel-file`). Files saved by Excel itself, and the
 * review workbooks this app writes, open fine; the contract test checks this,
 * including a workbook made by the original Python tool.
 *
 * **What you will find here:** {@link ExcelJsReviewWorkbookStore} and its private
 * sheet and workbook classes.
 *
 * @packageDocumentation
 */
import ExcelJS from "exceljs";
import type {
  CellFill,
  CellStyle,
  ReviewSheet,
  ReviewWorkbook,
  ReviewWorkbookStore,
  SheetSetup,
} from "../../kernel/ports";

/** Background colours (ARGB): light red, light green, dark blue. The same as the Python tool. */
const FILLS: Record<CellFill, string> = { warning: "FFFFD7D7", ok: "FFDFF0D8", header: "FF1F3A5F" };

/** A cell's content as text, whatever type ExcelJS returns. */
function text(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (v instanceof Date) return v.toISOString();
  const o = v as unknown as Record<string, unknown>;
  if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((t) => t.text).join("");
  if ("result" in o) return text(o.result as ExcelJS.CellValue);
  if (typeof o.text === "string") return o.text;
  return String(v);
}

/** White bold text on dark blue. */
function styleHeader(cell: ExcelJS.Cell) {
  cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: FILLS.header } };
}

/** Column number to letters: 1 -> A, 27 -> AA. */
function colLetter(n: number): string {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

/** One worksheet, seen through the `ReviewSheet` port. */
class Sheet implements ReviewSheet {
  constructor(private readonly ws: ExcelJS.Worksheet) {}
  get name() {
    return this.ws.name;
  }
  /** Number of the last row that has any value. */
  private lastRow(): number {
    let last = 0;
    this.ws.eachRow({ includeEmpty: false }, (_row, n) => { last = Math.max(last, n); });
    return last;
  }
  headers(): string[] {
    const row = this.ws.getRow(1);
    const out: string[] = [];
    for (let c = 1; c <= row.cellCount; c++) out.push(text(row.getCell(c).value));
    while (out.length && !out[out.length - 1]) out.pop();
    return out;
  }
  appendHeader(name: string): void {
    const c = this.headers().length + 1;
    const cell = this.ws.getRow(1).getCell(c);
    cell.value = name;
    styleHeader(cell);
  }
  dataRows(): string[][] {
    const last = this.lastRow();
    const cols = this.ws.columnCount;
    const rows: string[][] = [];
    for (let r = 2; r <= last; r++) {
      const row = this.ws.getRow(r);
      const vals: string[] = [];
      for (let c = 1; c <= cols; c++) vals.push(text(row.getCell(c).value));
      rows.push(vals);
    }
    return rows;
  }
  appendRow(values: string[]): number {
    const n = Math.max(this.lastRow(), 1) + 1;
    const row = this.ws.getRow(n);
    values.forEach((v, i) => { if (v !== "") row.getCell(i + 1).value = v; });
    row.commit();
    return n;
  }
  setCell(row: number, column: number, value: string | undefined, style?: CellStyle): void {
    const cell = this.ws.getRow(row).getCell(column);
    if (value !== undefined) cell.value = value === "" ? null : value;
    if (style?.fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: FILLS[style.fill] } };
    if (style?.wrap) cell.alignment = { wrapText: true, vertical: "top" };
  }
}

/** A workbook, seen through the `ReviewWorkbook` port. */
class Workbook implements ReviewWorkbook {
  constructor(private readonly wb: ExcelJS.Workbook) {}
  sheetNames(): string[] {
    return this.wb.worksheets.map((w) => w.name);
  }
  sheet(name: string): ReviewSheet {
    const ws = this.wb.getWorksheet(name);
    if (!ws) throw new Error(`Sheet not found: ${name}`);
    return new Sheet(ws);
  }
  addSheet(setup: SheetSetup): ReviewSheet {
    const ws = this.wb.addWorksheet(setup.name);
    const head = ws.getRow(1);
    setup.header.forEach((h, i) => {
      const cell = head.getCell(i + 1);
      cell.value = h;
      styleHeader(cell);
    });
    head.commit();
    if (setup.freezeAt) ws.views = [{ state: "frozen", xSplit: setup.freezeAt.column - 1, ySplit: setup.freezeAt.row - 1 }];
    for (const [col, w] of Object.entries(setup.columnWidths ?? {})) ws.getColumn(Number(col)).width = w;
    for (const v of setup.listValidations ?? []) {
      const L = colLetter(v.column);
      // ExcelJS applies a validation to a range via the sheet's validation model
      (ws as unknown as { dataValidations: { add(range: string, dv: ExcelJS.DataValidation): void } }).dataValidations.add(
        `${L}${v.fromRow}:${L}${v.toRow}`,
        { type: "list", allowBlank: true, formulae: [`"${v.values.join(",")}"`] },
      );
    }
    return new Sheet(ws);
  }
  async toBytes(): Promise<Uint8Array> {
    return new Uint8Array(await this.wb.xlsx.writeBuffer());
  }
}

/** Creates and opens review workbooks with ExcelJS. */
export class ExcelJsReviewWorkbookStore implements ReviewWorkbookStore {
  create(): ReviewWorkbook {
    return new Workbook(new ExcelJS.Workbook());
  }
  async load(bytes: Uint8Array): Promise<ReviewWorkbook> {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes.slice().buffer as ArrayBuffer);
    return new Workbook(wb);
  }
}
