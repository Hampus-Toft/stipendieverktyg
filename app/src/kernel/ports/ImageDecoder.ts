/**
 * # ImageDecoder - Port (interface)
 *
 * **What it does:** opens picture files (JPEG, PNG and similar), for example
 * phone photos of paper forms, as greyscale pixels.
 *
 * **Why it is a port:** the desktop app can use the browser engine's own picture
 * decoding, while Node (command line and tests) needs a library for it. The
 * port hides that difference.
 *
 * **What you will find here:** the {@link ImageDecoder} interface.
 *
 * **Implemented by:** `adapters/browser/BrowserImageDecoder.ts` (desktop app) and
 * `adapters/node/NodeImageDecoder.ts` (command line and tests).
 *
 * @packageDocumentation
 */
import type { GrayImage } from "./PdfPageRasterizer";

/** Opens picture files. */
export interface ImageDecoder {
  /**
   * Decodes a picture file.
   * @param bytes - The file's contents.
   * @param fileExtension - The file name's ending in lower case, with the dot (`".jpg"`).
   * @returns The picture, or `null` if this kind of file is not supported
   *   (for example `.heic` photos from iPhones).
   */
  decode(bytes: Uint8Array, fileExtension: string): Promise<GrayImage | null>;
}
