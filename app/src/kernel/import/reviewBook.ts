/**
 * # Review workbook - Kernel logic (importing)
 *
 * **What it does:** writes the import results into `ansokningar.xlsx`, the Excel
 * file the scholarship committee works in:
 * - **overview** sheet: one row per applicant with all warnings, and
 *   columns for the committee's decision, reviewer and comment
 * - **files** sheet: one row per submitted file, with its kind and signatures
 * - **one sheet per form** (`ansokan`, `sjalvdeklaration`, ...): one row per
 *   submitted form, one column per field
 *
 * **Language:** sheet names, column headers, drop-down choices and warnings are
 * written in the workbook's language. A workbook keeps the language it was
 * created in ({@link workbookLanguage}), because the committee's columns are
 * found again by their header text on the next import. Changing the app's
 * language therefore never adds duplicate columns to an existing workbook.
 *
 * **Why it is careful about existing content:** the import can be run again as
 * new applications arrive. Rows already present are not added twice, and the
 * committee's own entries are never overwritten. Only the computed columns of
 * the overview (warnings, forms, files) are refreshed.
 *
 * **What you will find here:** the sheet and column keys, {@link workbookLanguage},
 * {@link newReviewWorkbook} and the {@link ReviewBook} class. The same layout as
 * the original tool.
 *
 * @packageDocumentation
 */
import type { ReviewSheet, ReviewWorkbook, ReviewWorkbookStore } from "../ports";
import type { TemplateEntry } from "../model/template";
import {
  LANGUAGES,
  msg,
  type Catalogs,
  type Language,
  type Message,
  type Translate,
} from "../i18n/messages";
import type { ApplicantReport } from "./applicant";
import { kindText } from "./classify";
import { NOTE_PAPER_FORM, type FileReport } from "./inspectFile";
import type { Values } from "./readFields";
import { signatureCountText, signerListText } from "./signatures";

/** Choices in the review status drop-down; the first is the status of a new row. */
export const REVIEW_VALUES: readonly Message[] = [
  msg("import-workbook-option-notReviewed"),
  msg("import-workbook-option-approved"),
  msg("import-workbook-option-needsCompletion"),
  msg("import-workbook-option-rejected"),
];
/** Sheet with one row per applicant. */
export const OVERVIEW: Message = msg("import-workbook-sheet-overview");
/** Sheet with one row per file. */
export const FILES: Message = msg("import-workbook-sheet-files");

const COL = {
  folder: msg("import-workbook-column-folder"),
  reviewStatus: msg("import-workbook-column-reviewStatus"),
  reviewedBy: msg("import-workbook-column-reviewedBy"),
  comment: msg("import-workbook-column-comment"),
  warnings: msg("import-workbook-column-warnings"),
  forms: msg("import-workbook-column-forms"),
  attachments: msg("import-workbook-column-attachments"),
  file: msg("import-workbook-column-file"),
  kind: msg("import-workbook-column-kind"),
  signatures: msg("import-workbook-column-signatures"),
  signedBy: msg("import-workbook-column-signedBy"),
  note: msg("import-workbook-column-note"),
  language: msg("import-workbook-column-language"),
  version: msg("import-workbook-column-version"),
};
/** Overview columns: folder, status, reviewer, comment, then three computed columns. */
export const OVERVIEW_COLS: readonly Message[] = [
  COL.folder,
  COL.reviewStatus,
  COL.reviewedBy,
  COL.comment,
  COL.warnings,
  COL.forms,
  COL.attachments,
];
/** File sheet columns. */
export const FILE_COLS: readonly Message[] = [
  COL.folder,
  COL.file,
  COL.kind,
  COL.signatures,
  COL.signedBy,
  COL.note,
  COL.reviewStatus,
  COL.reviewedBy,
  COL.comment,
];
/** First columns of every form sheet; one column per field follows. */
export const FORM_META: readonly Message[] = [
  COL.folder,
  COL.file,
  COL.language,
  COL.version,
  COL.signatures,
  COL.signedBy,
  COL.warnings,
];
const FREEZE = { row: 2, column: 3 };
/** Excel's limit for sheet names. */
const MAX_SHEET_NAME = 31;

/**
 * The language an existing workbook was written in, recognised by the name of
 * its overview sheet.
 * @param wb - The opened workbook.
 * @param catalogs - The texts of every language.
 * @param fallback - Used when no language matches (for example a damaged workbook).
 */
export function workbookLanguage(wb: ReviewWorkbook, catalogs: Catalogs, fallback: Language): Language {
  const names = wb.sheetNames();
  return LANGUAGES.find((l) => names.includes(catalogs[l][OVERVIEW.key])) ?? fallback;
}

/**
 * A new review workbook with the overview and file sheets (form sheets are added as forms are found).
 * @param store - Creates the workbook.
 * @param t - Translates into the workbook's language.
 */
export function newReviewWorkbook(store: ReviewWorkbookStore, t: Translate): ReviewWorkbook {
  const wb = store.create();
  const choices = REVIEW_VALUES.map(t);
  wb.addSheet({
    name: t(OVERVIEW),
    header: OVERVIEW_COLS.map(t),
    freezeAt: FREEZE,
    columnWidths: {
      1: 24,
      2: 14,
      3: 14,
      4: 30,
      5: 60,
      6: 30,
      7: 40,
    },
    listValidations: [
      {
        column: 2,
        fromRow: 2,
        toRow: 5000,
        values: choices,
      },
    ],
  });
  wb.addSheet({
    name: t(FILES),
    header: FILE_COLS.map(t),
    freezeAt: FREEZE,
    columnWidths: {
      1: 24,
      2: 40,
      3: 18,
      4: 22,
      5: 40,
      6: 30,
      7: 14,
      8: 14,
      9: 30,
    },
    listValidations: [
      {
        column: 7,
        fromRow: 2,
        toRow: 5000,
        values: choices,
      },
    ],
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
 * const book = new ReviewBook(workbook, translator(catalogs.sv));
 * book.recordApplicant(report);
 * await fs.writeFile(path, await book.toBytes());
 * ```
 */
export class ReviewBook {
  private readonly overview: ReviewSheet;
  private readonly files: ReviewSheet;
  private readonly overviewRow = new Map<string, number>();
  private readonly filesDone: Set<string>;
  private readonly notReviewed: string;

  /**
   * @param wb - A new or opened workbook with the overview and file sheets.
   * @param t - Translates into the workbook's language (see {@link workbookLanguage}).
   */
  constructor(private readonly wb: ReviewWorkbook, private readonly t: Translate) {
    this.overview = wb.sheet(t(OVERVIEW));
    this.files = wb.sheet(t(FILES));
    this.notReviewed = t(REVIEW_VALUES[0]);
    this.overview.dataRows().forEach((r, i) => { if (r[0]) this.overviewRow.set(r[0], i + 2); });
    this.filesDone = keysOf(this.files);
  }

  /** Adds an applicant's forms and files (skipping rows already present) and refreshes their overview row. */
  recordApplicant(a: ApplicantReport): void {
    const t = this.t;
    for (const f of a.files) {
      if (f.form) {
        this.addFormRow(a.folder, f.name, f.form.entry, f.form.values, f.form.warnings, t(signatureCountText(f.signatures)), signerListText(f.signatures));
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
      : this.wb.addSheet({
        name,
        header: [...FORM_META.map(this.t), ...fieldNames],
        freezeAt: FREEZE,
        columnWidths: { 7: 50 },
      });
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
  private addFormRow(folder: string, file: string, entry: TemplateEntry, values: Values, warnings: Message[], sigText: string, signers: string) {
    const t = this.t;
    const { sheet, header } = this.sheetForForm(entry);
    if (keysOf(sheet).has(rowKey(folder, file))) return;
    const warningsColumn = t(COL.warnings);
    const row: Record<string, string> = {
      [t(COL.folder)]: folder,
      [t(COL.file)]: file,
      [t(COL.language)]: entry.lang,
      [t(COL.version)]: entry.hash,
      [t(COL.signatures)]: sigText,
      [t(COL.signedBy)]: signers,
      [warningsColumn]: warnings.map(t).join("\n"),
      ...values,
    };
    const r = sheet.appendRow(header.map((h) => row[h] ?? ""));
    sheet.setCell(r, header.indexOf(warningsColumn) + 1, undefined, { fill: warnings.length ? "warning" : "ok", wrap: true });
  }

  /** One row on the file sheet (skipped if already there). */
  private addFileRow(folder: string, f: FileReport) {
    const t = this.t;
    const key = rowKey(folder, f.name);
    if (this.filesDone.has(key)) return;
    const note = f.notes.map(t).join("; ");
    const r = this.files.appendRow([
      folder,
      f.name,
      t(kindText(f.kind)),
      t(signatureCountText(f.signatures)),
      signerListText(f.signatures),
      note,
      this.notReviewed,
    ]);
    this.files.setCell(r, 5, undefined, { wrap: true });
    const noteIsProblem = f.notes.some((n) => n.key !== NOTE_PAPER_FORM.key);
    if (f.signatures.some((s) => s.status !== "ok") || noteIsProblem) this.files.setCell(r, 4, undefined, { fill: "warning" });
    this.filesDone.add(key);
  }

  /** Creates or refreshes the applicant's overview row; the committee's columns are left alone. */
  private updateOverview(a: ApplicantReport) {
    const t = this.t;
    let r = this.overviewRow.get(a.folder);
    if (r === undefined) {
      r = this.overview.appendRow([a.folder, this.notReviewed]);
      this.overviewRow.set(a.folder, r);
    }
    const kinds = Object.entries(a.fileKinds)
      .map(([k, n]) => [t(kindText(k)), n] as const)
      .sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0))
      .map(([k, n]) => `${k}: ${n}`)
      .join(", ");
    this.overview.setCell(r, 5, a.warnings.map(t).join("\n"), { wrap: true, fill: a.warnings.length ? "warning" : "ok" });
    this.overview.setCell(r, 6, a.forms.map(t).join(", "), { wrap: true });
    this.overview.setCell(r, 7, kinds, { wrap: true });
  }
}
