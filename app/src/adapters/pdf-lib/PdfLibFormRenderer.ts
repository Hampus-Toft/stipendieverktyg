/**
 * # PdfLibFormRenderer - Adapter for the `PdfFormRenderer` port
 *
 * **Library:** `pdf-lib` (MIT). A pure-JavaScript library for creating PDFs,
 * including fillable form fields ("AcroForms").
 *
 * **What it does:** draws a `LayoutDocument` (made by our layout engine) as a
 * fillable PDF: texts, lines and boxes, then one form field per field item.
 *
 * **Good to know:**
 * - Text uses the Helvetica fonts built into every PDF reader, so no font files
 *   are embedded. Characters outside Western European letters are drawn as `?`
 *   (see `shared/winAnsi.ts`).
 * - Tick boxes and radio buttons get pdf-lib's default look (a tick mark, a
 *   round button). The Python tool drew crosses in square buttons. Both read the same.
 * - pdf-lib's original project is no longer actively developed. Should it ever
 *   need replacing, maintained alternatives with almost the same API exist
 *   (`@cantoo/pdf-lib`, `@libpdf/core`). Run the `PdfFormRenderer` contract test
 *   against the new adapter.
 *
 * **What you will find here:** {@link PdfLibFormRenderer}.
 *
 * @packageDocumentation
 */
import {
  PDFDocument,
  PDFHexString,
  PDFName,
  StandardFonts,
  rgb,
  type PDFField,
  type PDFFont,
  type PDFRadioGroup,
} from "pdf-lib";
import type { PdfFormRenderer } from "../../kernel/ports";
import type { FontStyle, LayoutDocument, Rgb } from "../../kernel/model/layout";
import { toWinAnsi } from "../shared/winAnsi";

/** Converts our colour type to pdf-lib's. */
const c = (v: Rgb) => rgb(v.r, v.g, v.b);
/** Colour of text typed into fields: almost black. */
const FIELD_TEXT = rgb(0.1, 0.1, 0.1);

/** Sets the help text shown when the mouse rests on a field (PDF key `TU`; pdf-lib has no method for it). */
function setTooltip(field: PDFField, tip: string) {
  field.acroField.dict.set(PDFName.of("TU"), PDFHexString.fromText(tip));
}

/** Draws layouts as fillable PDFs with pdf-lib. */
export class PdfLibFormRenderer implements PdfFormRenderer {
  async render(doc: LayoutDocument): Promise<Uint8Array> {
    const pdf = await PDFDocument.create();
    pdf.setTitle(doc.title);
    pdf.setProducer("Stipendieverktyg (pdf-lib)");
    pdf.setCreator("Stipendieverktyg");
    const fonts: Record<FontStyle, PDFFont> = {
      regular: await pdf.embedFont(StandardFonts.Helvetica),
      bold: await pdf.embedFont(StandardFonts.HelveticaBold),
      italic: await pdf.embedFont(StandardFonts.HelveticaOblique),
    };
    const form = pdf.getForm();
    const radios = new Map<string, PDFRadioGroup>();

    for (const lp of doc.pages) {
      const page = pdf.addPage([doc.width, doc.height]);
      for (const it of lp.items) {
        switch (it.kind) {
          case "text": {
            const font = fonts[it.font];
            const text = toWinAnsi(it.text);
            const w = font.widthOfTextAtSize(text, it.size);
            const x = it.align === "center" ? it.x - w / 2 : it.align === "right" ? it.x - w : it.x;
            page.drawText(text, {
              x,
              y: it.y,
              size: it.size,
              font,
              color: c(it.color),
            });
            break;
          }
          case "line":
            page.drawLine({
              start: { x: it.x1, y: it.y1 },
              end: { x: it.x2, y: it.y2 },
              thickness: it.width,
              color: c(it.color),
            });
            break;
          case "rect":
            page.drawRectangle({
              x: it.x,
              y: it.y,
              width: it.width,
              height: it.height,
              color: it.fill ? c(it.fill) : undefined,
              borderColor: it.stroke ? c(it.stroke) : undefined,
              borderWidth: it.stroke ? it.lineWidth : 0,
            });
            break;
          case "textField": {
            const f = form.createTextField(it.name);
            if (it.maxLength) f.setMaxLength(it.maxLength);
            if (it.comb && it.maxLength) f.enableCombing();
            if (it.multiline) f.enableMultiline();
            f.disableScrolling();
            f.addToPage(page, {
              x: it.x,
              y: it.y,
              width: it.width,
              height: it.height,
              font: fonts.regular,
              textColor: FIELD_TEXT,
              backgroundColor: c(it.style.background),
              borderColor: c(it.style.border),
              borderWidth: it.style.borderWidth,
            });
            f.setFontSize(it.fontSize);
            setTooltip(f, it.tooltip);
            break;
          }
          case "checkBox": {
            const cb = form.createCheckBox(it.name);
            cb.addToPage(page, {
              x: it.x,
              y: it.y,
              width: it.size,
              height: it.size,
              textColor: FIELD_TEXT,
              backgroundColor: c(it.style.background),
              borderColor: c(it.style.border),
              borderWidth: it.style.borderWidth,
            });
            setTooltip(cb, it.tooltip);
            break;
          }
          case "radio": {
            let g = radios.get(it.name);
            if (!g) {
              g = form.createRadioGroup(it.name);
              radios.set(it.name, g);
              setTooltip(g, it.tooltip);
            }
            g.addOptionToPage(it.value, page, {
              x: it.x,
              y: it.y,
              width: it.size,
              height: it.size,
              textColor: FIELD_TEXT,
              backgroundColor: c(it.style.background),
              borderColor: c(it.style.border),
              borderWidth: it.style.borderWidth,
            });
            break;
          }
        }
      }
    }
    return pdf.save();
  }
}
