/**
 * # PdfPageRasterizer - Port (interface)
 *
 * **What it does:** turns a PDF page into a picture (grey pixels), like a scanner
 * would.
 *
 * **Why it is a port:** when eduSign flattens a signed form, a ticked box is no
 * longer a "yes" value but just a drawn cross. The only reliable way to tell
 * ticked from empty is to look at the pixels. Drawing a PDF page needs a PDF
 * rendering library; this port hides which one.
 *
 * **What you will find here:** the {@link PdfPageRasterizer} interface, the
 * {@link RasterDocument} it opens, and the {@link GrayImage} picture type that
 * the scan-related ports also use.
 *
 * **Implemented by:** `adapters/pdfjs/PdfJs.ts` (pdf.js), drawing on a canvas
 * supplied by the app (`@napi-rs/canvas` in Node, the browser's canvas in the app).
 *
 * @packageDocumentation
 */

/**
 * A greyscale picture.
 *
 * @remarks
 * Pixels go row by row from the top-left corner. Each pixel is one byte:
 * 0 = black, 255 = white. Colour is converted with the standard TV weights
 * (0.299 red + 0.587 green + 0.114 blue), so every adapter gives the same
 * grey for the same colour and the ink threshold means the same everywhere.
 */
export interface GrayImage {
  /** Width in pixels. */
  width: number;
  /** Height in pixels. */
  height: number;
  /** `width x height` bytes. */
  pixels: Uint8Array;
}

/** An opened PDF whose pages can be drawn as pictures. */
export interface RasterDocument {
  /** Number of pages. */
  readonly pageCount: number;
  /**
   * Draws one page on a white background.
   * @param pageIndex - 0 for the first page.
   * @param scale - Pixels per PDF point. 1 gives 72 dots per inch; 3 gives 216.
   * @returns The picture; its size is the page size x `scale`, rounded down.
   */
  renderPage(pageIndex: number, scale: number): Promise<GrayImage>;
  /** Frees the memory used by the document. Call when done. */
  close(): Promise<void>;
}

/** Opens PDFs for drawing. */
export interface PdfPageRasterizer {
  /**
   * Opens a PDF.
   * @param bytes - The PDF file's contents.
   * @throws If the bytes are not a readable PDF.
   */
  open(bytes: Uint8Array): Promise<RasterDocument>;
}
