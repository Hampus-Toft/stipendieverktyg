/**
 * # ReviewWorkbookStore - Port (interface)
 *
 * **What it does:** creates, opens and saves the review workbook
 * (`ansokningar.xlsx`). That is the Excel file in which the scholarship
 * committee sees every application and records its decisions.
 *
 * **Why it is a port:** writing styled Excel files (colours, drop-down lists,
 * frozen header rows) needs a third-party library. The port describes only the
 * few operations the importer needs, so the library can be replaced by
 * implementing those operations again.
 *
 * **What you will find here:** the {@link ReviewWorkbookStore},
 * {@link ReviewWorkbook} and {@link ReviewSheet} interfaces, plus the small
 * {@link SheetSetup} and {@link CellStyle} types.
 *
 * **Implemented by:** `adapters/exceljs/ExcelJsReviewWorkbookStore.ts` (ExcelJS).
 *
 * @packageDocumentation
 */

/**
 * Background colours with a meaning:
 * `warning` = light red (look at this), `ok` = light green, `header` = dark blue.
 */
export type CellFill = "warning" | "ok" | "header";

/** How a cell should look. */
export interface CellStyle {
  /** Background colour. */
  fill?: CellFill;
  /** Wrap long text onto several lines inside the cell. */
  wrap?: boolean;
}

/** How to set up a new sheet. */
export interface SheetSetup {
  /** Tab name (Excel allows at most 31 characters). */
  name: string;
  /** Column headings for row 1. */
  header: string[];
  /** Column widths: column number (1 = A) -> width in Excel's character units. */
  columnWidths?: Record<number, number>;
  /**
   * Keep rows above and columns left of this cell in view while scrolling.
   * `{ row: 2, column: 3 }` is Excel's "freeze panes at C2".
   */
  freezeAt?: { row: number; column: number };
  /** Drop-down lists: the cells in `column`, rows `fromRow`-`toRow`, offer `values`. */
  listValidations?: { column: number; fromRow: number; toRow: number; values: string[] }[];
}

/**
 * One sheet. Rows and columns count from 1, as in Excel; row 1 holds the headings.
 */
export interface ReviewSheet {
  /** Tab name. */
  readonly name: string;
  /** The headings in row 1, left to right. */
  headers(): string[];
  /**
   * Adds a heading after the last one, styled like the others.
   * @param name - The new column's heading.
   */
  appendHeader(name: string): void;
  /**
   * The text of every row below the headings (`""` for empty cells).
   * Rows keep their position: index `i` is Excel row `i + 2`.
   */
  dataRows(): string[][];
  /**
   * Adds a row below the last used row.
   * @param values - Cell texts from column A onwards; `""` leaves a cell empty.
   * @returns The new row's number.
   */
  appendRow(values: string[]): number;
  /**
   * Changes one cell.
   * @param row - Row number (1 = headings).
   * @param column - Column number (1 = A).
   * @param value - New text, or `undefined` to keep the current text and only change the style.
   * @param style - Optional look.
   */
  setCell(row: number, column: number, value: string | undefined, style?: CellStyle): void;
}

/** An open workbook. */
export interface ReviewWorkbook {
  /** Tab names, left to right. */
  sheetNames(): string[];
  /**
   * An existing sheet.
   * @throws If there is no sheet with that name.
   */
  sheet(name: string): ReviewSheet;
  /** Adds a sheet with a styled heading row. */
  addSheet(setup: SheetSetup): ReviewSheet;
  /** The workbook as `.xlsx` bytes, ready to be saved. */
  toBytes(): Promise<Uint8Array>;
}

/**
 * Creates and opens review workbooks.
 *
 * @remarks
 * An opened workbook must be changed *in place*: everything the reviewers have
 * typed or formatted in Excel (decisions, comments, extra columns, colours) has
 * to survive when the importer adds new rows and saves.
 */
export interface ReviewWorkbookStore {
  /** A new, empty workbook (no sheets yet). */
  create(): ReviewWorkbook;
  /**
   * Opens an existing workbook.
   * @param bytes - The `.xlsx` file's contents.
   */
  load(bytes: Uint8Array): Promise<ReviewWorkbook>;
}
