/**
 * # Simulated paper copies - Test helpers
 *
 * **What it is:** helpers that fake a filled-in, photographed paper form: draw a
 * pen cross in a box, then tilt, stretch, add noise and save as JPEG. Used by
 * the paper end-to-end test and the UI smoke test.
 */
import type { GrayImage } from "../../src/kernel/ports";
import { loadOpenCvWithRequire } from "../../src/adapters/opencv/nodeLoader";

/** Resolution of the simulated print/scan: 200 dots per inch. */
export const DPI = 200;
/** Pixels per PDF point at {@link DPI}. */
export const S = DPI / 72;

/** Deterministic noise so the test is repeatable. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** Draw a pen cross inside a field rect (PDF points) on a page image at scale S. */
export function penCross(img: GrayImage, rect: number[], pageH: number) {
  const [
    x0,
    y0,
    x1,
    y1,
  ] = rect.map((v) => v * S);
  const top = pageH * S - y1;
  const bottom = pageH * S - y0;
  const steps = 200;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    for (const [x, y] of [[x0 + t * (x1 - x0), top + t * (bottom - top)], [x1 - t * (x1 - x0), top + t * (bottom - top)]]) {
      for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
        const px = Math.round(x + dx), py = Math.round(y + dy);
        if (px >= 0 && py >= 0 && px < img.width && py < img.height) img.pixels[py * img.width + px] = 30;
      }
    }
  }
}

/**
 * Simulates a bad phone photo of a page: perspective tilt on a grey table,
 * optional 180-degree rotation or a "thumb" over the bottom-right marker, sensor
 * noise, JPEG compression.
 * @returns The photo as JPEG bytes.
 */
export async function photograph(img: GrayImage, opts: { rotate180?: boolean; coverCorner?: boolean; seed?: number }): Promise<Uint8Array> {
  const rand = rng(opts.seed ?? 1);
  const { cv } = await loadOpenCvWithRequire();
  const src = new cv.Mat(img.height, img.width, cv.CV_8UC1);
  src.data.set(img.pixels);
  if (opts.coverCorner) {
    // a thumb over the bottom-right marker
    cv.rectangle(src, new cv.Point(img.width - 140, img.height - 140), new cv.Point(img.width, img.height), new cv.Scalar(90), -1);
  }
  const W = img.width, H = img.height;
  const from = cv.matFromArray(4, 1, cv.CV_32FC2, [
    0,
    0,
    W,
    0,
    W,
    H,
    0,
    H,
  ]);
  // keystone + slight rotation, like a phone held at an angle, on a bigger grey "table"
  const OW = Math.round(W * 1.25), OH = Math.round(H * 1.2);
  let to = [
    120,
    90,
    W + 40,
    160,
    W + 150,
    H + 120,
    60,
    H + 60,
  ];
  if (opts.rotate180) to = [
    to[4],
    to[5],
    to[6],
    to[7],
    to[0],
    to[1],
    to[2],
    to[3],
  ];
  const dst = cv.matFromArray(4, 1, cv.CV_32FC2, to);
  const M = cv.getPerspectiveTransform(from, dst);
  const out = new cv.Mat();
  cv.warpPerspective(src, out, M, new cv.Size(OW, OH), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(170));
  const noisy = new Uint8ClampedArray(out.data.length);
  for (let i = 0; i < noisy.length; i++) noisy[i] = out.data[i] + Math.round((rand() - 0.5) * 30);
  [
    src,
    from,
    dst,
    M,
    out,
  ].forEach((m) => m.delete());
  const { createCanvas } = await import("@napi-rs/canvas");
  const canvas = createCanvas(OW, OH);
  const ctx = canvas.getContext("2d");
  const data = ctx.createImageData(OW, OH);
  for (let i = 0; i < noisy.length; i++) data.data.set([
    noisy[i],
    noisy[i],
    noisy[i],
    255,
  ], i * 4);
  ctx.putImageData(data, 0, 0);
  return new Uint8Array(await canvas.encode("jpeg", 85));
}

