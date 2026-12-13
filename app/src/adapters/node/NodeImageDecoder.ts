/**
 * # NodeImageDecoder - Adapter for the `ImageDecoder` port
 *
 * **Library:** `@napi-rs/canvas` (MIT). A fast canvas for Node with built-in
 * picture decoding. Only used by the command line and tests; it is a development
 * dependency and not part of the app.
 *
 * **What it does:** opens JPEG/PNG/GIF/WebP files as greyscale pictures.
 *
 * **What you will find here:** {@link NodeImageDecoder}.
 *
 * @packageDocumentation
 */
import type { GrayImage, ImageDecoder } from "../../kernel/ports";
import { toGray } from "../shared/grayscale";

/** File endings this decoder handles. */
const SUPPORTED = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".webp",
]);

/** Opens pictures with @napi-rs/canvas. */
export class NodeImageDecoder implements ImageDecoder {
  async decode(bytes: Uint8Array, ext: string): Promise<GrayImage | null> {
    if (!SUPPORTED.has(ext)) return null;
    const { loadImage, createCanvas } = await import("@napi-rs/canvas");
    const img = await loadImage(Buffer.from(bytes));
    const canvas = createCanvas(img.width, img.height);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, img.width, img.height);
    ctx.drawImage(img, 0, 0);
    return toGray(ctx.getImageData(0, 0, img.width, img.height).data, img.width, img.height);
  }
}
