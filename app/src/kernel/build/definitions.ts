/**
 * # Definitions - Kernel logic (form building)
 *
 * **What it does:** turns the sheets of `blankettdefinitioner.xlsx` into
 * structured form definitions.
 *
 * **Why it exists:** the nation describes its forms in Excel, row by row, so
 * that non-programmers can change texts and add questions. This module is the
 * only place that knows how that workbook is organised:
 * - sheet **Blanketter**: one row per form (id, titles, file names, number of witnesses, ...)
 * - sheet **Gemensamt**: shared texts, usable anywhere as `{key}`
 * - sheet **Stipendier**: the scholarships applicants can tick
 * - sheet **Dokumenttyper** (optional): the kinds of document applicants attach (ADR 0012)
 * - one sheet **per form**, named by the form's id: one row per line on the form
 *
 * **What you will find here:** the {@link Row}, {@link FormDef} and
 * {@link Definitions} types, {@link rowsOf}, {@link parseDocumentKinds} and
 * {@link parseDefinitions}.
 *
 * @packageDocumentation
 */
import type { SheetData } from "../ports";
import type { DocumentKind } from "../model/template";
import { DefinitionError } from "../model/errors";
import { DEFINITIONS_FILE } from "../project/projectFiles";
import { msg } from "../i18n/messages";
import { rowRef, split } from "./texts";

/**
 * One spreadsheet row: column heading (in lower case) -> cell text.
 * The special key `_rad` holds the Excel row number, for error messages.
 */
export type Row = Record<string, string>;

/** One form. */
export interface FormDef {
  /** The form's row on the "Blanketter" sheet. */
  meta: Row;
  /** Form id, e.g. `"ansokan"`; also the name of its own sheet. */
  id: string;
  /** The rows of the form's own sheet, top to bottom. */
  rows: Row[];
}

/** Everything in the definitions workbook. */
export interface Definitions {
  /** Shared texts per language, from the "Gemensamt" sheet. English falls back to Swedish. */
  gem: { sv: Record<string, string>; en: Record<string, string> };
  /** Scholarships, from the "Stipendier" sheet. */
  stip: Row[];
  /** The forms marked for inclusion, in the order of the "Blanketter" sheet. */
  forms: FormDef[];
  /**
   * Kinds of document, from the "Dokumenttyper" sheet, in sheet order.
   * `undefined` when the sheet is missing or has no kinds: the importer then
   * keeps using the list in code.
   */
  kinds?: DocumentKind[];
}

/**
 * Turns a sheet into rows keyed by column heading. Rows where every cell is
 * empty are skipped; columns without a heading are ignored.
 */
export function rowsOf(sheet: SheetData): Row[] {
  const [headRow, ...rest] = sheet.rows;
  if (!headRow) return [];
  const head = headRow.map((h) => (h ?? "").toLowerCase());
  const out: Row[] = [];
  rest.forEach((r, i) => {
    const d: Row = {};
    r.forEach((v, j) => {
      if (j < head.length && head[j]) d[head[j]] = v ?? "";
    });
    if (Object.values(d).some((v) => v)) {
      d._rad = String(i + 2);
      out.push(d);
    }
  });
  return out;
}

/**
 * Reads the definitions from the workbook's sheets.
 * @param sheets - Every sheet, from a `SpreadsheetReader`.
 * @throws `DefinitionError` if a required sheet is missing, or a form listed on
 *   "Blanketter" has no sheet of its own.
 * @remarks Forms whose `med` column says `nej`/`no`/`n`/`0` are left out.
 *   Checking the rows of each form is done separately, by `validateForm`.
 */
export function parseDefinitions(sheets: SheetData[]): Definitions {
  const byName = new Map(sheets.map((s) => [s.name, s]));
  for (const name of ["Blanketter", "Gemensamt", "Stipendier"]) {
    if (!byName.has(name)) throw new DefinitionError(msg("build-dialog-error-sheetMissing", { sheet: name, file: DEFINITIONS_FILE }));
  }
  const gem: Definitions["gem"] = { sv: {}, en: {} };
  for (const r of rowsOf(byName.get("Gemensamt")!)) {
    if (r.nyckel) {
      gem.sv[r.nyckel] = r.svenska ?? "";
      gem.en[r.nyckel] = r.english || r.svenska || "";
    }
  }
  const stip = rowsOf(byName.get("Stipendier")!).filter((r) => r.nyckel);
  const forms: FormDef[] = [];
  for (const r of rowsOf(byName.get("Blanketter")!)) {
    if (!r.id) continue;
    const med = (r.med ?? "ja").toLowerCase();
    if ([
      "nej",
      "no",
      "n",
      "0",
    ].includes(med)) continue;
    const sheet = byName.get(r.id);
    if (!sheet) throw new DefinitionError(msg("build-dialog-error-formSheetMissing", { where: rowRef("Blanketter", r._rad), sheet: r.id }));
    forms.push({ meta: r, id: r.id, rows: rowsOf(sheet) });
  }
  const kindSheet = byName.get("Dokumenttyper");
  const kinds = kindSheet ? parseDocumentKinds(kindSheet) : [];
  return {
    gem,
    stip,
    forms,
    kinds: kinds.length ? kinds : undefined,
  };
}

/** Cell values that untick the `pdf` checkbox. Excel stores a checkbox as `TRUE`/`FALSE`. */
const NOT_PDF = new Set([
  "false",
  "falskt",
  "nej",
  "no",
  "0",
]);

/**
 * Reads the "Dokumenttyper" sheet: columns `nyckel`, `svenska`, `english`,
 * `nyckelord` (words separated by `;`) and `pdf` (a checkbox; empty counts as ticked).
 * @param sheet - The sheet.
 * @returns One kind per row with a key, in sheet order. Empty keywords are dropped,
 *   because an empty word would match every document.
 * @example
 * ```ts
 * // nyckel: personbevis | svenska: Personbevis | nyckelord: Personbevis; Skatteverket | pdf: TRUE
 * parseDocumentKinds(sheet)[0].keywords; // ["Personbevis", "Skatteverket"]
 * ```
 */
export function parseDocumentKinds(sheet: SheetData): DocumentKind[] {
  return rowsOf(sheet).filter((r) => r.nyckel).map((r) => ({
    key: r.nyckel,
    sv: r.svenska || r.nyckel,
    en: r.english || r.svenska || r.nyckel,
    keywords: split(r.nyckelord).filter((w) => w),
    pdf: !NOT_PDF.has((r.pdf ?? "").trim().toLowerCase()),
  }));
}
