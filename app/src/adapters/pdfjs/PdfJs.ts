/**
 * # PdfJsTextInspector, PdfJsRasterizer - Adapters for the `PdfTextInspector` and `PdfPageRasterizer` ports
 *
 * **Library:** `pdfjs-dist` (Apache-2.0). This is pdf.js, Mozilla's PDF engine,
 * the one inside Firefox. It is the most widely used PDF reader in JavaScript.
 *
 * **What it does:**
 * - extracts all text of a page with positions (to recognise forms and read
 *   flattened answers)
 * - draws pages as pictures (to see ticks in flattened forms and scanned PDFs)
 *
 * **Good to know:**
 * - pdf.js is loaded differently in the app (with a background "worker") and in
 *   Node, and needs a canvas to draw on. The composition root therefore passes in
 *   pdf.js's `getDocument` function and a canvas factory; this file never
 *   imports pdf.js itself.
 * - pdf.js skips text that lies outside the page. On flattened forms, text that
 *   overflows a field can run past the paper edge, and we want all of it. Text
 *   is therefore read from a copy of the PDF with enlarged page boxes, made with
 *   `pdf-lib` (see {@link withEnlargedPageBoxes}). Positions are unaffected.
 *
 * **What you will find here:** {@link PdfJsTextInspector}, {@link PdfJsRasterizer},
 * and the injection types {@link GetDocument} and {@link CreateCanvas}.
 *
 * @packageDocumentation
 */
import { PDFDocument } from "pdf-lib";
import { toGray } from "../shared/grayscale";
import type {
  PdfPageRasterizer,
  PdfTextDocument,
  PdfTextInspector,
  RasterDocument,
  TextRun,
} from "../../kernel/ports";

/* The few parts of the pdf.js API this file uses, described as plain types so
   that this file does not depend on how pdf.js was loaded. */
interface PdfJsViewport { width: number; height: number }
interface PdfJsTextItem { str?: string; transform?: number[]; width?: number; height?: number; hasEOL?: boolean }
interface PdfJsPage {
  getViewport(o: { scale: number }): PdfJsViewport;
  getTextContent(): Promise<{ items: PdfJsTextItem[] }>;
  render(o: { canvasContext: unknown; viewport: PdfJsViewport; canvas?: unknown }): { promise: Promise<void> };
  cleanup(): void;
}
interface PdfJsDocument {
  numPages: number;
  getPage(n: number): Promise<PdfJsPage>;
}
/** pdf.js's `getDocument` function, as passed in by the composition root. */
export type GetDocument = (params: Record<string, unknown>) => { promise: Promise<PdfJsDocument>; destroy(): Promise<void> };

/** The drawing methods this file needs from a canvas. */
export interface Canvas2D {
  /** Colour for {@link Canvas2D.fillRect}. */
  fillStyle: string | unknown;
  /** Paints a rectangle (used to start from a white page). */
  fillRect(x: number, y: number, w: number, h: number): void;
  /** Reads back the drawn pixels as RGBA bytes. */
  getImageData(x: number, y: number, w: number, h: number): { data: Uint8ClampedArray | Uint8Array };
}
/** A canvas: the browser's `<canvas>` in the app, `@napi-rs/canvas` in Node. */
export interface CanvasLike {
  /** Width in pixels. */
  width: number;
  /** Height in pixels. */
  height: number;
  /** The 2-D drawing interface. */
  getContext(kind: "2d"): Canvas2D | null;
}
/** Makes a blank canvas of the given size in pixels. */
export type CreateCanvas = (width: number, height: number) => CanvasLike;

/** Opens a PDF with pdf.js; returns the document and a function that frees it. */
async function openDoc(getDocument: GetDocument, params: Record<string, unknown>, bytes: Uint8Array) {
  // pdf.js takes ownership of (and may detach) the buffer, so give it a copy
  const task = getDocument({ ...params, data: bytes.slice(), isEvalSupported: false });
  return { doc: await task.promise, destroy: () => task.destroy() };
}

/** How far (in points) the page boxes are enlarged on every side for text extraction. */
const BOX_MARGIN = 2000;

/**
 * A copy of the PDF whose page boxes are enlarged, so pdf.js keeps text that
 * runs past the paper edge. Positions stay the same.
 * @returns The copy and the original page sizes, or `null` if no copy could be
 *   made (for example for encrypted files); then the original is used.
 */
async function withEnlargedPageBoxes(bytes: Uint8Array): Promise<{ bytes: Uint8Array; sizes: { width: number; height: number }[] } | null> {
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: false });
    const sizes = doc.getPages().map((p) => {
      const box = p.getCropBox();
      const media = p.getMediaBox();
      const big = {
        x: media.x - BOX_MARGIN,
        y: media.y - BOX_MARGIN,
        width: media.width + 2 * BOX_MARGIN,
        height: media.height + 2 * BOX_MARGIN,
      };
      p.setMediaBox(big.x, big.y, big.width, big.height);
      p.setCropBox(big.x, big.y, big.width, big.height);
      return { width: box.width, height: box.height };
    });
    return { bytes: await doc.save({ useObjectStreams: false }), sizes };
  } catch {
    return null;
  }
}

/** Extracts positioned text with pdf.js. */
export class PdfJsTextInspector implements PdfTextInspector {
  /**
   * @param getDocument - pdf.js's `getDocument`.
   * @param params - Extra pdf.js options (e.g. where its font data is, in Node).
   */
  constructor(private readonly getDocument: GetDocument, private readonly params: Record<string, unknown> = {}) {}

  async open(bytes: Uint8Array): Promise<PdfTextDocument> {
    const enlarged = await withEnlargedPageBoxes(bytes);
    const { doc, destroy } = await openDoc(this.getDocument, this.params, enlarged?.bytes ?? bytes);
    const pages: PdfJsPage[] = [];
    for (let i = 1; i <= doc.numPages; i++) pages.push(await doc.getPage(i));
    const sizes = enlarged?.sizes ?? pages.map((p) => p.getViewport({ scale: 1 }));
    return {
      pageCount: doc.numPages,
      pageSize: (i) => ({ width: sizes[i].width, height: sizes[i].height }),
      textRuns: async (i): Promise<TextRun[]> => {
        const tc = await pages[i].getTextContent();
        return tc.items
          .filter((it) => typeof it.str === "string" && it.transform)
          .map((it) => ({
            text: it.str!,
            x: it.transform![4],
            y: it.transform![5],
            width: it.width ?? 0,
            height: it.height ?? 0,
            endOfLine: !!it.hasEOL,
          }));
      },
      close: destroy,
    };
  }
}

/** Draws PDF pages as greyscale pictures with pdf.js. */
export class PdfJsRasterizer implements PdfPageRasterizer {
  /**
   * @param getDocument - pdf.js's `getDocument`.
   * @param createCanvas - Makes canvases to draw on.
   * @param params - Extra pdf.js options.
   */
  constructor(
    private readonly getDocument: GetDocument,
    private readonly createCanvas: CreateCanvas,
    private readonly params: Record<string, unknown> = {},
  ) {}

  async open(bytes: Uint8Array): Promise<RasterDocument> {
    const { doc, destroy } = await openDoc(this.getDocument, this.params, bytes);
    return {
      pageCount: doc.numPages,
      renderPage: async (i, scale) => {
        const page = await doc.getPage(i + 1);
        const vp = page.getViewport({ scale });
        const w = Math.floor(vp.width);
        const h = Math.floor(vp.height);
        const canvas = this.createCanvas(w, h);
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
        const img = toGray(ctx.getImageData(0, 0, w, h).data, w, h);
        page.cleanup();
        return img;
      },
      close: destroy,
    };
  }
}
