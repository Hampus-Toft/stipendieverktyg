// Simulated photos of the test sheets. Usage: tsx kit/simulate.ts sheets.pdf outdir N
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createNodePorts } from "../../src/composition/node";
import { loadOpenCvWithRequire } from "../../src/adapters/opencv/nodeLoader";
import { S, penCross, rng } from "../../test/support/paper";
import type { GrayImage } from "../../src/kernel/ports";
import { CELL_H, CELL_W, SHEETS, TO_TICK, sheetLabel, tickBoxes } from "./variants";
const { cv } = await loadOpenCvWithRequire();
const { createCanvas, loadImage } = await import("@napi-rs/canvas");
const ports = await createNodePorts();
const r = await ports.rasterizer.open(new Uint8Array(await readFile(process.argv[2])));
const OUT = process.argv[3], N = Number(process.argv[4] ?? 3);
type Cond = { scale: number; blur: number; lo: number; hi: number; shadow: number; noise: number; q: number };
const CONDS: Record<string, Cond> = {
  good:   { scale: 1.0,  blur: 0,   lo: 0,  hi: 255, shadow: 0,  noise: 30, q: 85 },
  lowres: { scale: 0.7,  blur: 0.4, lo: 0,  hi: 255, shadow: 0,  noise: 30, q: 70 },
  dim:    { scale: 0.85, blur: 0,   lo: 60, hi: 175, shadow: 60, noise: 40, q: 80 },
  blur:   { scale: 0.85, blur: 0.6, lo: 0,  hi: 255, shadow: 0,  noise: 30, q: 80 },
  harsh:  { scale: 0.7,  blur: 0.3, lo: 60, hi: 175, shadow: 60, noise: 40, q: 70 },
  extreme: { scale: 0.6, blur: 0.4, lo: 70, hi: 160, shadow: 50, noise: 45, q: 60 },
};

async function shoot(img: GrayImage, c: Cond, seed: number): Promise<GrayImage> {
  const rand = rng(seed * 7919);
  const src = new cv.Mat(img.height, img.width, cv.CV_8UC1);
  src.data.set(img.pixels);
  const W = img.width, H = img.height, k = c.scale;
  const j = () => (rand() - 0.5) * 160;
  const OW = Math.round(W * 1.25 * k), OH = Math.round(H * 1.2 * k);
  const to = [120 + j(), 90 + j(), W + 40 + j(), 160 + j(), W + 150 + j(), H + 120 + j(), 60 + j(), H + 60 + j()].map((v) => v * k);
  const from = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, W, 0, W, H, 0, H]);
  const dst = cv.matFromArray(4, 1, cv.CV_32FC2, to);
  const M = cv.getPerspectiveTransform(from, dst);
  const out = new cv.Mat();
  cv.warpPerspective(src, out, M, new cv.Size(OW, OH), cv.INTER_AREA, cv.BORDER_CONSTANT, new cv.Scalar(170));
  if (c.blur > 0) cv.GaussianBlur(out, out, new cv.Size(0, 0), c.blur * k * 2);
  const px = new Uint8ClampedArray(out.data.length);
  const ang = rand() * Math.PI * 2;
  for (let y = 0; y < OH; y++) for (let x = 0; x < OW; x++) {
    const i = y * OW + x;
    const v = c.lo + (out.data[i] / 255) * (c.hi - c.lo);
    const sh = c.shadow * (0.5 + 0.5 * ((x / OW - 0.5) * Math.cos(ang) + (y / OH - 0.5) * Math.sin(ang)) * 2);
    px[i] = v - Math.max(0, sh) + (rand() - 0.5) * c.noise;
  }
  [src, from, dst, M, out].forEach((m) => m.delete());
  const canvas = createCanvas(OW, OH);
  const ctx = canvas.getContext("2d");
  const data = ctx.createImageData(OW, OH);
  for (let i = 0; i < px.length; i++) data.data.set([px[i], px[i], px[i], 255], i * 4);
  ctx.putImageData(data, 0, 0);
  const jpg = await canvas.encode("jpeg", c.q);
  const im = await loadImage(jpg);
  const c2 = createCanvas(OW, OH); const x2 = c2.getContext("2d"); x2.drawImage(im, 0, 0);
  const rgba = x2.getImageData(0, 0, OW, OH).data;
  const g = new Uint8ClampedArray(OW * OH);
  for (let i = 0; i < g.length; i++) g[i] = rgba[i * 4];
  return { width: OW, height: OH, pixels: g } as GrayImage;
}


const PH = 841.89;
for (let sheet = 0; sheet < SHEETS; sheet++) {
  const page = await r.renderPage(sheet, S);
  for (let q = 0; q < 4; q++) {
    const cell = sheet * 4 + q, ox = (q % 2) * CELL_W, oy = q < 2 ? CELL_H : 0;
    for (const i of TO_TICK[cell]) { const [x0, y0, x1, y1] = tickBoxes()[i]; penCross(page, [x0 + ox, y0 + oy, x1 + ox, y1 + oy], PH); }
  }
  for (const [name, c] of Object.entries(CONDS)) for (let seed = 1; seed <= N; seed++) {
    const p = await shoot(page, c, seed + sheet * 100);
    const cc = createCanvas(p.width, p.height); const cx = cc.getContext("2d"); const dd = cx.createImageData(p.width, p.height);
    for (let i = 0; i < p.pixels.length; i++) dd.data.set([p.pixels[i], p.pixels[i], p.pixels[i], 255], i * 4);
    cx.putImageData(dd, 0, 0);
    await writeFile(join(OUT, `ark${sheetLabel(sheet)}-${name}-${seed}.jpg`), await cc.encode("jpeg", 92));
  }
}
process.exit(0);
