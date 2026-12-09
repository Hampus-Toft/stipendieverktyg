/**
 * # ReadExcelFileSpreadsheetReader — Adapter for the `SpreadsheetReader` port
 *
 * **Library:** `read-excel-file` (MIT). A small, maintained `.xlsx` reader that
 * works both in the app and in Node.
 *
 * **What it does:** reads every sheet of `blankettdefinitioner.xlsx` as text.
 *
 * **Why this library:** ExcelJS, used for writing the review workbook, failed
 * to open the definitions workbook (it cannot follow comment files stored with
 * absolute paths, as some tools save them). SheetJS's current version is only
 * published on its own website, and the npm copy is old with known security
 * fixes missing. `read-excel-file` reads the workbook correctly.
 *
 * **What you will find here:** {@link ReadExcelFileSpreadsheetReader} and {@link cellText}.
 *
 * @packageDocumentation
 */
import readXlsxFile from "read-excel-file/universal";
import type { SheetData, SpreadsheetReader } from "../../kernel/ports";

/** What read-excel-file returns for a cell. */
type Cell = string | number | boolean | Date | null | undefined;

/**
 * A cell as text, following the rules of the `SpreadsheetReader` port: whole
 * numbers without decimals, `True`/`False` for yes/no cells (as the Python tool
 * showed them), dates as `YYYY-MM-DD HH:MM:SS`, text trimmed.
 */
export function cellText(v: Cell): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "True" : "False";
  if (v instanceof Date) {
    const p = (n: number) => String(n).padStart(2, "0");
    return `${v.getUTCFullYear()}-${p(v.getUTCMonth() + 1)}-${p(v.getUTCDate())} ${p(v.getUTCHours())}:${p(v.getUTCMinutes())}:${p(v.getUTCSeconds())}`;
  }
  return String(v).trim();
}

/** Reads spreadsheets with read-excel-file. */
export class ReadExcelFileSpreadsheetReader implements SpreadsheetReader {
  async readSheets(bytes: Uint8Array): Promise<SheetData[]> {
    const sheets = await readXlsxFile(bytes.slice().buffer as ArrayBuffer);
    return sheets.map((s) => ({
      name: s.sheet,
      rows: (s.data as Cell[][]).map((row) => row.map(cellText)),
    }));
  }
}
