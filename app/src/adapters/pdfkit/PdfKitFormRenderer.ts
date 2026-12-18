/**
 * # PdfKitFormRenderer - Adapter for the `PdfFormRenderer` port
 *
 * **Library:** `pdfkit` (MIT), which embeds TrueType fonts through `fontkit`.
 *
 * **What it does:** draws a `LayoutDocument` as a fillable, **tagged PDF/UA-1**
 * file (ADR 0013). Besides what is printed, the PDF holds a *structure tree*: it
 * says what each piece of the page is and in which order to read it, so a screen
 * reader can read the form aloud and the Tab key moves through it in order.
 * - Each text becomes a heading (`H1`, `H2`) or a paragraph (`P`), as its role in
 *   the layout says. Lines of one wrapped text stay in one element. E-mail and web
 *   addresses become `Link` elements with a link a reader can tab to.
 * - Decoration (version code, page number), lines, boxes and scan marks are
 *   marked as *artifacts*, which screen readers skip.
 * - Every fillable field sits in its own `Form` element, with a tooltip (`/TU`).
 * - The document gets its language (`/Lang`), its title shown in the window, the
 *   PDF/UA marker, and tab order by structure on every page (`/Tabs /S`).
 *
 * **Why this library:** pdf-lib cannot write a structure tree; PDFKit can, and it
 * runs in a browser too (the app's web view and the applicant self-check page).
 *
 * **Good to know (PDFKit's quirks, fixed here):**
 * - PDFKit's form helpers write no appearance streams (what a field looks like
 *   before anyone types) and cannot set `MaxLen`. This adapter therefore writes
 *   each field dictionary itself through `annotate`, and draws the appearances
 *   (background, border, tick, dot) as small content streams. No ZapfDingbats
 *   font is used for ticks, so every font in the file is embedded, as PDF/UA asks.
 * - PDFKit loads Helvetica by default, and its browser build has no Helvetica
 *   files. `font: null` turns that off; every text uses the embedded font.
 * - For `subset: "PDF/UA"`, PDFKit also writes a PDF/A-1 `CIDSet`, which veraPDF
 *   rejects. See {@link skipCidSet}.
 * - Some of PDFKit's methods for tagging are missing from its type definitions;
 *   {@link PdfKitInternals} lists the ones used here.
 *
 * **What you will find here:** {@link PdfKitFormRenderer} and {@link PdfKitRendererOptions}.
 *
 * @packageDocumentation
 */
import PDFDocument from "pdfkit";
import type { PdfFormRenderer } from "../../kernel/ports";
import type {
  FieldStyle,
  FontStyle,
  LayoutDocument,
  LayoutText,
  Rgb,
} from "../../kernel/model/layout";
import type { FormFontFiles } from "../shared/formFonts";

/** Options of the renderer. */
export interface PdfKitRendererOptions {
  /**
   * Embed the whole regular font for typed-in text, so a reader can show any
   * letter an applicant types (such as "ễ"), not only the letters printed on the
   * form. Makes each PDF about 300 KB larger. Default `true`.
   */
  embedCompleteFieldFont?: boolean;
}

/** The parts of PDFKit's document API used here that its type definitions lack. */
interface PdfKitInternals {
  /** Creates a structure element of PDF type `type` (such as `"P"`), with content drawn by `children`. */
  struct(type: string, options?: object, children?: (() => void) | unknown[]): PdfKitStruct;
  /** Adds a top-level element to the document's structure tree. */
  addStructure(element: PdfKitStruct): void;
  /** Starts marked content, such as an artifact. */
  markContent(tag: string, options?: object): void;
  /** Ends the marked content started last. */
  endMarkedContent(): void;
  /** Starts the AcroForm (the list of fillable fields) with the current font. */
  initForm(options?: object): void;
  /** Creates an indirect PDF object. */
  ref(data: object): PdfKitRef;
  /** Adds an annotation (a field widget or a link) to the current page. */
  annotate(x: number, y: number, w: number, h: number, options: object): void;
  /** The current page's annotations, last added last. */
  page: { annotations: PdfKitRef[] };
  /** The current font; `id` is its resource name, such as `F1`. */
  _font: { id: string };
  /** The catalogue, holding the AcroForm. */
  _root: { data: { AcroForm: { data: { Fields: PdfKitRef[]; NeedAppearances?: boolean } } } };
  /** The PDF/A or PDF/UA part number; see {@link skipCidSet}. */
  subset: unknown;
}

/** A structure element. */
interface PdfKitStruct {
  /** Adds a child element, or content drawn by a function. */
  add(child: PdfKitStruct | (() => void)): PdfKitStruct;
  /** Ends the element (no more children). */
  end(): void;
}

/** An indirect PDF object. */
interface PdfKitRef {
  /** The object's dictionary. */
  data: Record<string, unknown>;
  /** Writes the object, with `chunk` as its stream. */
  end(chunk?: string): void;
}

/** Field flags (ISO 32000-1, sections 12.7.3.1 and 12.7.4). */
const FLAGS = {
  multiline: 1 << 12,
  noToggleToOff: 1 << 14,
  radio: 1 << 15,
  doNotScroll: 1 << 23,
  comb: 1 << 24,
} as const;

/** Annotation flag "Print": the field is printed with the page. */
const PRINT = 4;

/** Colour of text typed into fields, ticks and dots: almost black, as a PDF operator. */
const FIELD_INK = "0.1 0.1 0.1 rg";

/** A number written for a PDF content stream: at most 3 decimals. */
const num = (v: number) => (Math.round(v * 1000) / 1000).toString();
/** A colour as a PDF array. */
const rgbArray = (c: Rgb) => [c.r, c.g, c.b];
/** A colour as a PDF operator: `rg` sets the fill colour, `RG` the stroke colour. */
const rgbOperator = (c: Rgb, op: "rg" | "RG") => `${num(c.r)} ${num(c.g)} ${num(c.b)} ${op}`;
/** A colour as PDFKit takes it. */
const hex = (c: Rgb) => "#" + [c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
/** A text as a PDF text string (PDFKit writes `String` objects as text, plain strings as names). */
const pdfText = (s: string) => new String(s);

/**
 * PDFKit writes a PDF/A-1 `CIDSet` whenever its part number is the number 1, so
 * also for PDF/UA-1, and veraPDF rejects it (rule 7.21.4.2-2). The string `"1"`
 * still writes part 1 in the metadata, but skips the `CIDSet`.
 */
function skipCidSet(doc: PdfKitInternals) {
  doc.subset = "1";
}

/** The structure type of a printed text, or `null` for decoration (an artifact). */
function structureType(text: LayoutText): "H1" | "H2" | "P" | null {
  switch (text.role.type) {
    case "heading":
      return text.role.level === 1 ? "H1" : "H2";
    case "decoration":
      return null;
    default:
      // labels and help texts are paragraphs too: PDF has no better standard type for them
      return "P";
  }
}

/** Draws layouts as tagged, fillable PDF/UA-1 files with PDFKit. */
export class PdfKitFormRenderer implements PdfFormRenderer {
  /**
   * @param fonts - The font files for the three styles; the same files `PdfKitTextMetrics` measures with.
   * @param options - See {@link PdfKitRendererOptions}.
   */
  constructor(
    private readonly fonts: FormFontFiles,
    private readonly options: PdfKitRendererOptions = {},
  ) {}

  async render(layout: LayoutDocument): Promise<Uint8Array> {
    const doc = new PDFDocument({
      autoFirstPage: false,
      font: null,
      size: [layout.width, layout.height],
      margin: 0,
      pdfVersion: "1.7",
      tagged: true,
      subset: "PDF/UA",
      lang: layout.lang,
      displayTitle: true,
      info: {
        Title: layout.title,
        Producer: "Stipendieverktyg (pdfkit)",
        Creator: "Stipendieverktyg",
      },
    } as unknown as PDFKit.PDFDocumentOptions);
    const pdf = doc as unknown as PdfKitInternals & PDFKit.PDFDocument;
    skipCidSet(pdf);
    const chunks: Uint8Array[] = [];
    const done = new Promise<void>((resolve, reject) => {
      doc.on("data", (chunk: Uint8Array) => chunks.push(chunk));
      doc.on("end", () => resolve());
      doc.on("error", reject);
    });

    for (const style of ["regular", "bold", "italic"] as FontStyle[]) doc.registerFont(style, this.fonts[style] as unknown as Buffer);
    const root = pdf.struct("Document");
    pdf.addStructure(root);
    const height = layout.height;
    const radioGroups = new Map<string, PdfKitRef>();
    /** The element of the text drawn last, kept open while the next lines continue it. */
    let openText: PdfKitStruct | null = null;
    const closeText = () => {
      openText?.end();
      openText = null;
    };
    /** Adds a widget to the structure tree in its own `Form` element. */
    const formElement = () => {
      const element = pdf.struct("Form");
      root.add(element);
      return element;
    };

    for (const page of layout.pages) {
      doc.addPage({ size: [layout.width, layout.height], margin: 0 });
      if (page === layout.pages[0]) {
        doc.font("regular");
        pdf.initForm({ embedFonts: this.options.embedCompleteFieldFont ?? true });
      }
      closeText();
      for (const item of page.items) {
        switch (item.kind) {
          case "text": {
            const type = structureType(item);
            if (type === null) {
              closeText();
              pdf.markContent("Artifact", { type: "Pagination" });
              this.drawText(doc, item, height);
              pdf.endMarkedContent();
              break;
            }
            if (!item.continues || openText === null) {
              closeText();
              openText = pdf.struct(type);
              root.add(openText);
            }
            this.drawTaggedText(pdf, openText, item, height);
            break;
          }
          case "image": {
            closeText();
            if (item.alt) {
              const figure = pdf.struct("Figure", { alt: item.alt } as never, () => {
                doc.save().opacity(item.opacity).image(item.dataUrl, item.x, height - item.y - item.height, { width: item.width, height: item.height }).restore();
              });
              root.add(figure);
            } else {
              pdf.markContent("Artifact", { type: "Layout" });
              doc.save().opacity(item.opacity).image(item.dataUrl, item.x, height - item.y - item.height, { width: item.width, height: item.height }).restore();
              pdf.endMarkedContent();
            }
            break;
          }
          case "line":
            pdf.markContent("Artifact", { type: "Layout" });
            doc.save()
              .moveTo(item.x1, height - item.y1)
              .lineTo(item.x2, height - item.y2)
              .lineWidth(item.width)
              .strokeColor(hex(item.color))
              .stroke()
              .restore();
            pdf.endMarkedContent();
            break;
          case "rect":
            pdf.markContent("Artifact", { type: "Layout" });
            doc.save().rect(item.x, height - item.y - item.height, item.width, item.height);
            if (item.fill && item.stroke) doc.lineWidth(item.lineWidth).fillAndStroke(hex(item.fill), hex(item.stroke));
            else if (item.fill) doc.fill(hex(item.fill));
            else if (item.stroke) doc.lineWidth(item.lineWidth).stroke(hex(item.stroke));
            doc.restore();
            pdf.endMarkedContent();
            break;
          case "textField": {
            doc.font("regular");
            let flags: number = FLAGS.doNotScroll;
            if (item.multiline) flags |= FLAGS.multiline;
            if (item.comb && item.maxLength) flags |= FLAGS.comb;
            const element = formElement();
            pdf.annotate(item.x, height - item.y - item.height, item.width, item.height, {
              Subtype: "Widget",
              FT: "Tx",
              T: pdfText(item.name),
              TU: pdfText(item.tooltip),
              Ff: flags,
              ...(item.maxLength ? { MaxLen: item.maxLength } : {}),
              // default appearance of typed text: font resource, size, colour
              DA: pdfText(`/${pdf._font.id} ${num(item.fontSize)} Tf ${FIELD_INK}`),
              MK: { BG: rgbArray(item.style.background), BC: rgbArray(item.style.border) },
              BS: { W: item.style.borderWidth, S: "S" },
              F: PRINT,
              AP: { N: this.appearance(pdf, item.width, item.height, item.style, "/Tx BMC EMC") },
              structParent: element,
            });
            element.end();
            this.addField(pdf, this.lastAnnotation(pdf));
            break;
          }
          case "checkBox": {
            const element = formElement();
            pdf.annotate(item.x, height - item.y - item.size, item.size, item.size, {
              Subtype: "Widget",
              FT: "Btn",
              T: pdfText(item.name),
              TU: pdfText(item.tooltip),
              V: "Off",
              AS: "Off",
              // CA: the caption a reader draws when it rebuilds the look ("4" is a tick in ZapfDingbats)
              MK: { BG: rgbArray(item.style.background), BC: rgbArray(item.style.border), CA: pdfText("4") },
              BS: { W: item.style.borderWidth, S: "S" },
              F: PRINT,
              AP: {
                N: {
                  Yes: this.appearance(pdf, item.size, item.size, item.style, this.tick(item.size)),
                  Off: this.appearance(pdf, item.size, item.size, item.style, ""),
                },
              },
              structParent: element,
            });
            element.end();
            this.addField(pdf, this.lastAnnotation(pdf));
            break;
          }
          case "radio": {
            let group = radioGroups.get(item.name);
            if (!group) {
              // the group is the field; each button is a widget under it (ended by PDFKit's endAcroForm)
              group = pdf.ref({
                FT: "Btn",
                Ff: FLAGS.radio | FLAGS.noToggleToOff,
                T: pdfText(item.name),
                TU: pdfText(item.tooltip),
                V: "Off",
                Kids: [],
              });
              radioGroups.set(item.name, group);
              this.addField(pdf, group);
            }
            const element = formElement();
            pdf.annotate(item.x, height - item.y - item.size, item.size, item.size, {
              Subtype: "Widget",
              Parent: group,
              TU: pdfText(item.tooltip),
              AS: "Off",
              // CA "l" is a dot in ZapfDingbats
              MK: { BG: rgbArray(item.style.background), BC: rgbArray(item.style.border), CA: pdfText("l") },
              BS: { W: item.style.borderWidth, S: "S" },
              F: PRINT,
              AP: {
                N: {
                  [item.value]: this.appearance(pdf, item.size, item.size, item.style, this.dot(item.size), true),
                  Off: this.appearance(pdf, item.size, item.size, item.style, "", true),
                },
              },
              structParent: element,
            });
            element.end();
            (group.data.Kids as PdfKitRef[]).push(this.lastAnnotation(pdf));
            break;
          }
        }
      }
    }
    closeText();
    // Every field has a complete appearance, so readers need not rebuild them
    // (PDF/UA validators and some readers dislike this flag).
    delete pdf._root.data.AcroForm.data.NeedAppearances;
    root.end();
    doc.end();
    await done;
    const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0));
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  }

  /** Where a text starts on the left, after its alignment. */
  private left(doc: PDFKit.PDFDocument, text: LayoutText): number {
    doc.font(text.font).fontSize(text.size);
    const width = doc.widthOfString(text.text);
    return text.align === "center" ? text.x - width / 2 : text.align === "right" ? text.x - width : text.x;
  }

  /** Draws `text` (or the part `from`-`to` of it) on its baseline, without line breaks. */
  private drawText(doc: PDFKit.PDFDocument, text: LayoutText, pageHeight: number, from = 0, to = text.text.length) {
    const left = this.left(doc, text);
    const before = from > 0 ? doc.widthOfString(text.text.slice(0, from)) : 0;
    doc.fillColor(hex(text.color)).text(text.text.slice(from, to), left + before, pageHeight - text.y, {
      lineBreak: false,
      baseline: "alphabetic",
    });
  }

  /**
   * Draws a text into the structure element `element`. Its links become `Link`
   * elements with a link annotation over the address, so a reader can tab to it
   * and a screen reader announces it as a link.
   */
  private drawTaggedText(pdf: PdfKitInternals & PDFKit.PDFDocument, element: PdfKitStruct, text: LayoutText, pageHeight: number) {
    let at = 0;
    for (const link of text.links ?? []) {
      if (link.start > at) {
        const from = at;
        element.add(() => this.drawText(pdf, text, pageHeight, from, link.start));
      }
      const linkElement = pdf.struct("Link");
      element.add(linkElement);
      linkElement.add(() => this.drawText(pdf, text, pageHeight, link.start, link.end));
      const left = this.left(pdf, text) + pdf.widthOfString(text.text.slice(0, link.start));
      const width = pdf.widthOfString(text.text.slice(link.start, link.end));
      pdf.annotate(left, pageHeight - text.y - text.size * 0.8, width, text.size * 1.05, {
        Subtype: "Link",
        A: { S: "URI", URI: pdfText(link.target) },
        // PDF/UA: a link annotation needs a text alternative
        Contents: pdfText(text.text.slice(link.start, link.end)),
        F: PRINT,
        structParent: linkElement,
      });
      linkElement.end();
      at = link.end;
    }
    if (at < text.text.length) {
      const from = at;
      element.add(() => this.drawText(pdf, text, pageHeight, from));
    }
  }

  /** The annotation added last on the current page. */
  private lastAnnotation(pdf: PdfKitInternals): PdfKitRef {
    return pdf.page.annotations[pdf.page.annotations.length - 1];
  }

  /** Adds a top-level field to the form's field list. */
  private addField(pdf: PdfKitInternals, field: PdfKitRef) {
    pdf._root.data.AcroForm.data.Fields.push(field);
  }

  /** An appearance stream: the field's background and border, then `inner` (a tick, a dot or nothing). */
  private appearance(pdf: PdfKitInternals, w: number, h: number, style: FieldStyle, inner: string, round = false): PdfKitRef {
    const b = style.borderWidth;
    const shape = round ? this.circle(w / 2, h / 2, Math.min(w, h) / 2 - b / 2) : `${num(b / 2)} ${num(b / 2)} ${num(w - b)} ${num(h - b)} re`;
    const content = [
      "q",
      rgbOperator(style.background, "rg"),
      rgbOperator(style.border, "RG"),
      `${num(b)} w`,
      shape,
      "B",
      "Q",
      inner,
    ].join("\n");
    const ref = pdf.ref({
      Type: "XObject",
      Subtype: "Form",
      BBox: [
        0,
        0,
        w,
        h,
      ],
      Resources: {},
    });
    ref.end(content);
    return ref;
  }

  /** A circle path around (`cx`, `cy`) made of four Bézier curves. */
  private circle(cx: number, cy: number, r: number): string {
    const k = 0.5523 * r;
    return [
      `${num(cx + r)} ${num(cy)} m`,
      `${num(cx + r)} ${num(cy + k)} ${num(cx + k)} ${num(cy + r)} ${num(cx)} ${num(cy + r)} c`,
      `${num(cx - k)} ${num(cy + r)} ${num(cx - r)} ${num(cy + k)} ${num(cx - r)} ${num(cy)} c`,
      `${num(cx - r)} ${num(cy - k)} ${num(cx - k)} ${num(cy - r)} ${num(cx)} ${num(cy - r)} c`,
      `${num(cx + k)} ${num(cy - r)} ${num(cx + r)} ${num(cy - k)} ${num(cx + r)} ${num(cy)} c`,
    ].join("\n");
  }

  /** A tick mark drawn as a path (no font needed). */
  private tick(s: number): string {
    return [
      "q",
      FIELD_INK,
      FIELD_INK.replace("rg", "RG"),
      `${num(s * 0.12)} w 1 J 1 j`,
      `${num(s * 0.22)} ${num(s * 0.52)} m ${num(s * 0.42)} ${num(s * 0.28)} l ${num(s * 0.78)} ${num(s * 0.74)} l S`,
      "Q",
    ].join("\n");
  }

  /** A filled dot for a chosen radio button. */
  private dot(s: number): string {
    return [
      "q",
      FIELD_INK,
      this.circle(s / 2, s / 2, s * 0.22),
      "f",
      "Q",
    ].join("\n");
  }
}
