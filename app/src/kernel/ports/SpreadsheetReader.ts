/**
 * # SpreadsheetReader - Port (interface)
 *
 * **What it does:** reads every sheet of an Excel file as plain text. It is used
 * for `blankettdefinitioner.xlsx`, the workbook in which the nation describes its
 * forms.
 *
 * **Why it is a port:** reading `.xlsx` files needs a third-party library, and
 * such libraries differ in what they can open. (The first one we tried, ExcelJS,
 * could not open this very workbook.) Behind this interface the library can be
 * swapped without touching the code that interprets the definitions.
 *
 * **What you will find here:** the {@link SpreadsheetReader} interface and the
 * {@link SheetData} type.
 *
 * **Implemented by:** `adapters/read-excel-file/ReadExcelFileSpreadsheetReader.ts`.
 *
 * @packageDocumentation
 */

/** The contents of one sheet. */
export interface SheetData {
  /** The sheet's name as shown on its tab in Excel. */
  name: string;
  /**
   * The cells as text, row by row. `rows[0]` is the sheet's first row (the
   * column headings). Rows keep their position, so `rows[i]` is Excel row `i + 1`.
   */
  rows: string[][];
}

/**
 * Reads a spreadsheet file into plain text.
 *
 * @remarks
 * Rules every implementation must follow, so that the definitions are read
 * the same way no matter which library is used:
 * - empty cells become `""`
 * - whole numbers have no decimals: `150`, not `150.0`
 * - formulas give their last calculated result
 * - text with formatting gives just the text
 * - text is trimmed (no leading or trailing spaces)
 *
 * Empty rows at the end of a sheet may be left out.
 */
export interface SpreadsheetReader {
  /**
   * Reads every sheet of an `.xlsx` file.
   * @param bytes - The file's contents.
   * @returns One entry per sheet, in workbook order.
   */
  readSheets(bytes: Uint8Array): Promise<SheetData[]>;
}
