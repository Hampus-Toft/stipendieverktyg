/**
 * # PdfKitTextMetrics - Adapter for the `TextMetrics` port
 *
 * **Library:** `pdfkit` (MIT), which measures with `fontkit`.
 *
 * **What it does:** tells the layout engine how wide a text is in the font the
 * forms embed (Noto Sans, see `shared/formFonts.ts`).
 *
 * **Why measured this way:** it measures with the very same PDFKit call that
 * `PdfKitFormRenderer` uses to place text (`widthOfString`), with the same font
 * files, so measuring and drawing agree, kerning included.
 *
 * **What you will find here:** {@link PdfKitTextMetrics}.
 *
 * @packageDocumentation
 */
import PDFDocument from "pdfkit";
import type { TextMetrics } from "../../kernel/ports";
import type { FontStyle } from "../../kernel/model/layout";
import type { FormFontFiles } from "../shared/formFonts";

/** Text widths in the embedded form font. */
export class PdfKitTextMetrics implements TextMetrics {
  private readonly doc: PDFKit.PDFDocument;

  /** @param fonts - The same font files the renderer embeds. */
  constructor(fonts: FormFontFiles) {
    // a document that is never written: only its font measuring is used ("font: null" skips loading Helvetica)
    this.doc = new PDFDocument({ autoFirstPage: false, font: null } as unknown as PDFKit.PDFDocumentOptions);
    for (const style of ["regular", "bold", "italic"] as FontStyle[]) this.doc.registerFont(style, fonts[style] as unknown as Buffer);
  }

  widthOf(text: string, font: FontStyle, size: number): number {
    return this.doc.font(font).fontSize(size).widthOfString(text);
  }
}
