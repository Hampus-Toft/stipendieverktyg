/**
 * # BrowserImageDecoder - Adapter for the `ImageDecoder` port (+ canvas factory)
 *
 * **Library:** none. Uses the picture decoding and `<canvas>` built into the
 * app's web view.
 *
 * **What it does:** opens photos of paper forms as greyscale pictures inside the
 * app, and makes canvases for drawing PDF pages.
 *
 * **What you will find here:** {@link BrowserImageDecoder} and {@link createBrowserCanvas}.
 *
 * @packageDocumentation
 */
import type { GrayImage, ImageDecoder } from "../../kernel/ports";
import { toGray } from "../shared/grayscale";

/** File endings this decoder handles (what browser engines can decode everywhere). */
const SUPPORTED = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".webp",
]);

/** Opens pictures with the web view's own decoder. */
export class BrowserImageDecoder implements ImageDecoder {
  async decode(bytes: Uint8Array, ext: string): Promise<GrayImage | null> {
    if (!SUPPORTED.has(ext)) return null;
    const bitmap = await createImageBitmap(new Blob([bytes.slice().buffer as ArrayBuffer]));
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, bitmap.width, bitmap.height);
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return toGray(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
  }
}

/** Makes a canvas for pdf.js to draw pages on (passed to `PdfJsRasterizer`). */
export function createBrowserCanvas(width: number, height: number) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c as unknown as {
    width: number;
    height: number;
    getContext(kind: "2d"): CanvasRenderingContext2D | null;
  };
}
