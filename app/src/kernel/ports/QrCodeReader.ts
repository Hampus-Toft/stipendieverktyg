/**
 * # QrCodeReader - Port (interface)
 *
 * **What it does:** reads QR codes in a picture. Each printed page carries a
 * small QR code that says which form and version it is.
 *
 * **Why it is a port:** decoding QR codes is done by a dedicated library. It is
 * a separate port from `ScanRectifier` on purpose: OpenCV, used for the
 * markers, turned out to decode small QR codes poorly. A specialised QR library
 * is used instead. Separate ports let each job use the best tool.
 *
 * **What you will find here:** the {@link QrCodeReader} interface.
 *
 * **Implemented by:** `adapters/zxing/ZxingQrReader.ts` (zxing-wasm).
 *
 * @packageDocumentation
 */
import type { GrayImage } from "./PdfPageRasterizer";

/** Reads QR codes. */
export interface QrCodeReader {
  /**
   * Finds and decodes QR codes.
   * @param image - The picture to search.
   * @returns The text of every QR code that could be decoded (possibly none).
   */
  read(image: GrayImage): Promise<string[]>;
}
