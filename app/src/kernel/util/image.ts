/**
 * # Image helpers - Utility
 *
 * **What it is:** two small picture operations: cut out a rectangle, and enlarge.
 *
 * **Why it exists:** the scan reader cuts the QR code area out of a straightened
 * page and enlarges it before decoding. These operations are so simple that
 * they do not need an image library, which keeps the core free of one.
 *
 * **What you will find here:** {@link cropImage} and {@link enlargeImage}.
 *
 * @packageDocumentation
 */
import type { GrayImage } from "../ports";

/**
 * Cuts a rectangle out of a picture. Parts outside the picture are left out.
 * @param left - Left edge, in pixels.
 * @param top - Top edge, in pixels.
 * @param width - Width, in pixels.
 * @param height - Height, in pixels.
 */
export function cropImage(img: GrayImage, left: number, top: number, width: number, height: number): GrayImage {
  const x0 = Math.max(0, Math.floor(left));
  const y0 = Math.max(0, Math.floor(top));
  const x1 = Math.min(img.width, Math.ceil(left + width));
  const y1 = Math.min(img.height, Math.ceil(top + height));
  const w = Math.max(0, x1 - x0);
  const h = Math.max(0, y1 - y0);
  const px = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) px.set(img.pixels.subarray((y0 + y) * img.width + x0, (y0 + y) * img.width + x0 + w), y * w);
  return { width: w, height: h, pixels: px };
}

/**
 * Enlarges a picture by repeating each pixel (no smoothing). This keeps the
 * black and white squares of a QR code crisp.
 * @param factor - Whole number; 3 makes the picture three times as wide and high.
 */
export function enlargeImage(img: GrayImage, factor: number): GrayImage {
  const f = Math.max(1, Math.round(factor));
  const w = img.width * f;
  const h = img.height * f;
  const px = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const src = Math.floor(y / f) * img.width;
    for (let x = 0; x < w; x++) px[y * w + x] = img.pixels[src + Math.floor(x / f)];
  }
  return { width: w, height: h, pixels: px };
}
