/**
 * # Greyscale conversion — Adapter helper (shared)
 *
 * **What it is:** turns colour pixels into the `GrayImage` format the ports use.
 *
 * **Why it is shared:** every adapter that produces pictures (PDF rendering,
 * photo decoding in Node and in the app) must convert colour in exactly the same
 * way. Otherwise the tick-detection threshold would mean different things
 * depending on where a picture came from.
 *
 * **What you will find here:** {@link toGray}.
 *
 * @packageDocumentation
 */
import type { GrayImage } from "../../kernel/ports";

/**
 * Converts RGBA pixels (4 bytes each: red, green, blue, opacity) to grey using
 * the standard TV weights 0.299 R + 0.587 G + 0.114 B, rounded down. This is the
 * same formula as the Python tool's image library (PIL `convert("L")`).
 * Opacity is ignored; draw on white first.
 */
export function toGray(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): GrayImage {
  const px = new Uint8Array(width * height);
  for (let i = 0, j = 0; j < px.length; i += 4, j++) {
    px[j] = Math.floor((rgba[i] * 299 + rgba[i + 1] * 587 + rgba[i + 2] * 114) / 1000);
  }
  return { width, height, pixels: px };
}
