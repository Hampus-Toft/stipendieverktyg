/**
 * # PdfTextInspector — Port (interface)
 *
 * **What it does:** finds every piece of text in a PDF and where on the page it
 * is.
 *
 * **Why it is a port:** extracting text with positions needs a PDF library.
 * The importer uses it for two things: recognising a form by the code in its
 * footer, and reading the answers of forms that eduSign has "flattened" (turned
 * from fillable fields into plain printed text) when they were signed.
 *
 * **What you will find here:** the {@link PdfTextInspector} interface, the
 * {@link PdfTextDocument} it opens, and the {@link TextRun} type.
 *
 * **Implemented by:** `adapters/pdfjs/PdfJs.ts` (pdf.js, Mozilla's PDF engine).
 *
 * @packageDocumentation
 */

/**
 * A piece of text drawn in one go, with its position.
 *
 * @remarks
 * Positions are in PDF points measured from the bottom-left corner of the page,
 * with all scaling and moving already applied (also for text inside flattened
 * form fields).
 */
export interface TextRun {
  /** The text. */
  text: string;
  /** Left edge of the text's baseline. */
  x: number;
  /** Height of the baseline above the bottom of the page. */
  y: number;
  /** How far the text reaches to the right, in points. */
  width: number;
  /** The text's height (about the font size), in points. */
  height: number;
  /** `true` if this is the last piece of a visual line, when the library knows it. */
  endOfLine: boolean;
}

/** An opened PDF from which text can be read page by page. */
export interface PdfTextDocument {
  /** Number of pages. */
  readonly pageCount: number;
  /**
   * Size of a page.
   * @param pageIndex - 0 for the first page.
   * @returns Width and height in points.
   */
  pageSize(pageIndex: number): { width: number; height: number };
  /**
   * All text on a page.
   * @param pageIndex - 0 for the first page.
   */
  textRuns(pageIndex: number): Promise<TextRun[]>;
  /** Frees the memory used by the document. Call when done. */
  close(): Promise<void>;
}

/** Opens PDFs for text extraction. */
export interface PdfTextInspector {
  /**
   * Opens a PDF.
   * @param bytes - The PDF file's contents.
   * @throws If the bytes are not a readable PDF.
   */
  open(bytes: Uint8Array): Promise<PdfTextDocument>;
}
