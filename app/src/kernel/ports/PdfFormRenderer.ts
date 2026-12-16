/**
 * # PdfFormRenderer - Port (interface)
 *
 * **What it does:** turns a finished page layout (texts, lines, fill-in boxes,
 * tick boxes) into a PDF file that people can fill in on their computer.
 *
 * **Why it is a port:** creating PDFs needs a third-party PDF library. The
 * layout itself is calculated by our own code (`kernel/build/layoutEngine.ts`)
 * and handed over in a library-neutral form (`LayoutDocument`). Replacing the
 * PDF library therefore means writing one new adapter; the layout rules stay put.
 *
 * **What you will find here:** the {@link PdfFormRenderer} interface.
 *
 * **Implemented by:** `adapters/pdfkit/PdfKitFormRenderer.ts` (PDFKit), which
 * writes tagged PDF/UA-1 files (ADR 0013).
 *
 * @packageDocumentation
 */
import type { LayoutDocument } from "../model/layout";

/**
 * Draws a {@link LayoutDocument} as a fillable PDF.
 *
 * @remarks
 * Requirements (checked by `pdfFormRendererContract` in `test/contracts`):
 * - every `textField`, `checkBox` and `radio` item becomes a fillable PDF field
 *   ("AcroForm" field) with exactly the given name
 * - `radio` items that share a name form one group; `value` is what the group
 *   is set to when that button is chosen
 * - text is drawn so that a text extractor returns the same characters; the
 *   importer recognises forms by the small code in the footer
 * - the document title is stored in the PDF's properties
 */
export interface PdfFormRenderer {
  /**
   * Creates the PDF.
   * @param doc - What to draw, page by page.
   * @returns The PDF file's bytes.
   */
  render(doc: LayoutDocument): Promise<Uint8Array>;
}
