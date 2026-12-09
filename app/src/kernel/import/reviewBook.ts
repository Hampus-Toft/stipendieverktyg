/**
 * # Review workbook — Kernel logic (importing)
 *
 * **What it does:** writes the import results into `ansokningar.xlsx`, the Excel
 * file the scholarship committee works in:
 * - **Översikt** (overview): one row per applicant with all warnings, and
 *   columns for the committee's decision, reviewer and comment
 * - **Bilagor** (files): one row per submitted file, with its kind and signatures
 * - **one sheet per form** (`ansokan`, `sjalvdeklaration`, …): one row per
 *   submitted form, one column per field
 *
 * **Why it is careful about existing content:** the import can be run again as
 * new applications arrive. Rows already present are not added twice, and the
 * committee's own entries are never overwritten. Only the computed columns of
 * the overview (warnings, forms, files) are refreshed.
 *
 * **What you will find here:** the sheet and column names, {@link newReviewWorkbook}
 * and the {@link ReviewBook} class. The same layout as the original tool.
 *
 * @packageDocumentation
 */
import type { ReviewSheet, ReviewWorkbook, ReviewWorkbookStore } from "../ports";
import type { TemplateEntry } from "../model/template";
import type { ApplicantReport } from "./applicant";
import { NOTE_PAPER_FORM, type FileReport } from "./inspectFile";
import type { Values } from "./readFields";
import { signatureCountText, signerListText } from "./signatures";

/** Choices in the "granskning" (review status) drop-down. */
export const REVIEW_VALUES = ["Ej granskad", "Godkänd", "Komplettering", "Avslag"];
/** Status of a new row. */
export const NOT_REVIEWED = REVIEW_VALUES[0];
/** Sheet with one row per applicant. */
export const OVERVIEW = "Översikt";
/** Sheet with one row per file. */
export const FILES = "Bilagor";
/** Overview columns: folder, status, reviewer, comment, then three computed columns. */
export const OVERVIEW_COLS = ["mapp", "granskning", "granskad_av", "kommentar", "varningar", "blanketter", "bilagor"];
/** File sheet columns. */
export const FILE_COLS = ["mapp", "fil", "typ", "signaturer", "signerad_av", "anmärkning", "granskning", "granskad_av", "kommentar"];
/** First columns of every form sheet; one column per field follows. */
export const FORM_META = ["mapp", "fil", "språk", "version", "signaturer", "signerad_av", "varningar"];
const FREEZE = { row: 2, column: 3 };
/** Excel's limit for sheet names. */
const MAX_SHEET_NAME = 31;

/** A new review workbook with the overview and file sheets (form sheets are added as forms are found). */
export function newReviewWorkbook(store: ReviewWorkbookStore): ReviewWorkbook {
  const wb = store.create();
  wb.addSheet({
    name: OVERVIEW,
    header: OVERVIEW_COLS,
    freezeAt: FREEZE,
    columnWidths: { 1: 24, 2: 14, 3: 14, 4: 30, 5: 60, 6: 30, 7: 40 },
    listValidations: [{ column: 2, fromRow: 2, toRow: 5000, values: REVIEW_VALUES }],
  });
  wb.addSheet({
    name: FILES,
    header: FILE_COLS,
    freezeAt: FREEZE,
    columnWidths: { 1: 24, 2: 40, 3: 18, 4: 22, 5: 40, 6: 30, 7: 14, 8: 14, 9: 30 },
    listValidations: [{ column: 7, fromRow: 2, toRow: 5000, values: REVIEW_VALUES }],
  });
  return wb;
}

/** Identifies a row by folder and file name. */
function rowKey(folder: string, file: string): string {
  return `${folder}\u0000${file}`;
}

/** The folder/file pairs already in a sheet. */
function keysOf(sheet: ReviewSheet): Set<string> {
  return new Set(sheet.dataRows().map((r) => rowKey(r[0] ?? "", r[1] ?? "")));
}

/**
 * Writes applicants into a review workbook.
 * @example
 * ```ts
 * const book = new ReviewBook(workbook);
 * book.recordApplicant(report);
 * await fs.writeFile(path, await book.toBytes());
 * ```
 */
export class ReviewBook {
  private readonly overview: ReviewSheet;
  private readonly files: ReviewSheet;
  private readonly overviewRow = new Map<string, number>();
  private readonly filesDone: Set<string>;

  /** @param wb - A new or opened workbook with the overview and file sheets. */
  constructor(private readonly wb: ReviewWorkbook) {
    this.overview = wb.sheet(OVERVIEW);
    this.files = wb.sheet(FILES);
    this.overview.dataRows().forEach((r, i) => { if (r[0]) this.overviewRow.set(r[0], i + 2); });
    this.filesDone = keysOf(this.files);
  }

  /** Adds an applicant's forms and files (skipping rows already present) and refreshes their overview row. */
  recordApplicant(a: ApplicantReport): void {
    for (const f of a.files) {
      if (f.form) {
        this.addFormRow(a.folder, f.name, f.form.entry, f.form.values, f.form.warnings, signatureCountText(f.signatures), signerListText(f.signatures));
      }
      this.addFileRow(a.folder, f);
    }
    for (const p of a.paperForms) {
      this.addFormRow(a.folder, p.form.files.join(", "), p.form.entry, p.form.values, p.warnings, "", "");
    }
    this.updateOverview(a);
  }

  /** The workbook as `.xlsx` bytes. */
  toBytes(): Promise<Uint8Array> {
    return this.wb.toBytes();
  }

  /** The sheet for a form, created if needed; columns for new fields are added at the end. */
  private sheetForForm(entry: TemplateEntry): { sheet: ReviewSheet; header: string[] } {
    const fieldNames = [...new Set(entry.fields.map((f) => f.name))];
    const name = entry.id.slice(0, MAX_SHEET_NAME);
    const sheet = this.wb.sheetNames().includes(name)
      ? this.wb.sheet(name)
      : this.wb.addSheet({ name, header: [...FORM_META, ...fieldNames], freezeAt: FREEZE, columnWidths: { 7: 50 } });
    const header = sheet.headers();
    for (const n of fieldNames) {
      if (!header.includes(n)) {
        sheet.appendHeader(n);
        header.push(n);
      }
    }
    return { sheet, header };
  }

  /** One row on a form sheet (skipped if the folder/file pair is already there). */
  private addFormRow(folder: string, file: string, entry: TemplateEntry, values: Values, warnings: string[], sigText: string, signers: string) {
    const { sheet, header } = this.sheetForForm(entry);
    if (keysOf(sheet).has(rowKey(folder, file))) return;
    const row: Record<string, string> = {
      mapp: folder, fil: file, "språk": entry.lang, version: entry.hash,
      signaturer: sigText, signerad_av: signers, varningar: warnings.join("\n"), ...values,
    };
    const r = sheet.appendRow(header.map((h) => row[h] ?? ""));
    sheet.setCell(r, header.indexOf("varningar") + 1, undefined, { fill: warnings.length ? "warning" : "ok", wrap: true });
  }

  /** One row on the file sheet (skipped if already there). */
  private addFileRow(folder: string, f: FileReport) {
    const key = rowKey(folder, f.name);
    if (this.filesDone.has(key)) return;
    const r = this.files.appendRow([folder, f.name, f.kind, signatureCountText(f.signatures), signerListText(f.signatures), f.note, NOT_REVIEWED]);
    this.files.setCell(r, 5, undefined, { wrap: true });
    const noteIsProblem = !!f.note && f.note !== NOTE_PAPER_FORM;
    if (f.signatures.some((s) => s.status !== "OK") || noteIsProblem) this.files.setCell(r, 4, undefined, { fill: "warning" });
    this.filesDone.add(key);
  }

  /** Creates or refreshes the applicant's overview row; the committee's columns are left alone. */
  private updateOverview(a: ApplicantReport) {
    let r = this.overviewRow.get(a.folder);
    if (r === undefined) {
      r = this.overview.appendRow([a.folder, NOT_REVIEWED]);
      this.overviewRow.set(a.folder, r);
    }
    this.overview.setCell(r, 5, a.warnings.join("\n"), { wrap: true, fill: a.warnings.length ? "warning" : "ok" });
    this.overview.setCell(r, 6, a.forms.join(", "), { wrap: true });
    this.overview.setCell(r, 7, a.fileTypes, { wrap: true });
  }
}
