// Throwaway PoC: how well do smaller / lighter scan marks survive bad photos?
import { copyFile, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildForms } from "../src/kernel/build/buildForms";
import { readScannedPage } from "../src/kernel/import/scans";
import { templateId, type TemplateIndex } from "../src/kernel/model/template";
import { createNodeBuildPorts, createNodePorts } from "../src/composition/node";
import { S, penCross, photograph } from "../test/support/paper";
import { loadOpenCvWithRequire } from "../src/adapters/opencv/nodeLoader";
import type { GrayImage } from "../src/kernel/ports";

const FIX = join(process.cwd(), "test", "fixtures");
const ticked = ["stip_andberg", "stip_gefle"];

function adjust(img: GrayImage, f: (v: number) => number): GrayImage {
  const out = new Uint8ClampedArray(img.pixels.length);
  for (let i = 0; i < out.length; i++) out[i] = f(img.pixels[i]);
  return { ...img, pixels: out as unknown as GrayImage["pixels"] };
}
async function cvOp(img: GrayImage, op: (cv: any, src: any, dst: any) => void): Promise<GrayImage> {
  const { cv } = await loadOpenCvWithRequire();
  const src = new cv.Mat(img.height, img.width, cv.CV_8UC1); src.data.set(img.pixels);
  const dst = new cv.Mat(); op(cv, src, dst);
  const res = { width: dst.cols, height: dst.rows, pixels: new Uint8ClampedArray(dst.data) } as unknown as GrayImage;
  src.delete(); dst.delete(); return res;
}

async function main() {
  const out = process.argv[2];
  const dir = await mkdtemp(join(tmpdir(), "marks-"));
  await copyFile(join(FIX, "blanketter.json"), join(dir, "blanketter.json"));
  if (process.env.POC_WM) {
    const defs = JSON.parse(await readFile(join(dir, "blanketter.json"), "utf8"));
    defs.images = JSON.parse(await readFile("/tmp/img/images.json", "utf8"));
    for (const f of defs.forms) f.watermark = JSON.parse(process.env.POC_WM);
    await writeFile(join(dir, "blanketter.json"), JSON.stringify(defs));
  }
  const report = await buildForms(await createNodeBuildPorts(), dir);
  const built = report.built.find((f) => f.formId === "ansokan" && f.lang === "sv")!;
  const tid = templateId(built.formId, built.lang, built.hash);
  const index: TemplateIndex = JSON.parse(await readFile(join(dir, "mallar", "index.json"), "utf8"));
  const entry = index[tid];
  const ports = await createNodePorts();
  const pdf = new Uint8Array(await readFile(join(dir, "mallar", `${tid}.pdf`)));
  const r = await ports.rasterizer.open(pdf);
  const page = await r.renderPage(0, S);
  await r.close();
  for (const f of entry.fields) if (f.page === 0 && ticked.includes(f.name)) penCross(page, f.rect, entry.scan!.pageHeight);
  const conditions: Record<string, () => Promise<GrayImage>> = {
    good: async () => page,
    dim: async () => adjust(page, (v) => 95 + v * 0.45),
    blur: async () => cvOp(page, (cv, s, d) => cv.GaussianBlur(s, d, new cv.Size(0, 0), 1.6)),
    lowres: async () => cvOp(page, (cv, s, d) => cv.resize(s, d, new cv.Size(0, 0), 0.6, 0.6, cv.INTER_AREA)),
    dimBlurLowres: async () => cvOp(adjust(page, (v) => 95 + v * 0.45), (cv, s, d) => { const t = new cv.Mat(); cv.GaussianBlur(s, t, new cv.Size(0, 0), 1.5); cv.resize(t, d, new cv.Size(0, 0), 0.7, 0.7, cv.INTER_AREA); t.delete(); }),
  };
  const result: Record<string, string> = {};
  for (const [name, make] of Object.entries(conditions)) {
    const img = await make();
    let ok = 0; const fails: string[] = [];
    const seeds = 6;
    for (let seed = 1; seed <= seeds; seed++) {
      const jpg = await photograph(img, { seed, rotate180: seed % 2 === 0 });
      const gray = await ports.scans.images.decode(jpg, ".jpg");
      const res = await readScannedPage(ports.scans, gray!, index);
      const truth = (f: { name: string; kind: string; value?: string }) => ticked.includes(f.name);
      const wrong = res.entry ? entry.fields.filter((f) => f.page === 0 && f.kind === "check").filter((f) => !!res.values[f.name] !== truth(f)).map((f) => f.name) : [];
      if (wrong.length) fails.push("wrongTicks:" + wrong.join("+"));
      const ticksOk = res.entry && wrong.length === 0;
      if (res.entry && res.note === null && ticksOk) ok++; else if (res.note) fails.push((res.note as any).key ?? JSON.stringify(res.note));
      if (out && seed === 1) await writeFile(join(out, `${name}.jpg`), jpg);
    }
    result[name] = `${ok}/${seeds}` + (fails.length ? " " + [...new Set(fails)].map((f) => f.replace("import-log-warning-", "")).join(",") : "");
  }
  console.log(JSON.stringify({ mm: process.env.POC_MARK_MM ?? "8", qr: process.env.POC_QR_MM ?? "8", grey: process.env.POC_MARK_GREY ?? "0", ...result }));
}
main();
