// Usage: tsx kit/read-photos.ts <photo files or folders...>  -> per-photo, per-cell results + summary per variant
import { readdir, readFile, stat } from "node:fs/promises";
import { extname, join } from "node:path";
import { createNodePorts } from "../../src/composition/node";
import { scorePhoto } from "./score";
import { kitCodeReader } from "./codeReader";
const ports = await createNodePorts();
const scans = { ...ports.scans, qr: await kitCodeReader() };
const files: string[] = [];
for (const a of process.argv.slice(2)) {
  if ((await stat(a)).isDirectory()) for (const f of (await readdir(a)).sort()) { if (/\.(jpe?g|png|heic|webp)$/i.test(f)) files.push(join(a, f)); }
  else files.push(a);
}
// File names like "ark1-dim-2.jpg" are grouped by the middle part (the condition).
const cond = (f: string) => (/^[^-]+-([^-.]+)/.exec(f.split(/[\\/]/).pop()!)?.[1] ?? "all");
const sum = new Map<string, { n: number; marks: number; qr: number; ticks: number }>();
const add = (key: string, c: { markers: number; qr: boolean; ticks: boolean }) => {
  const s = sum.get(key) ?? { n: 0, marks: 0, qr: 0, ticks: 0 };
  s.n++; if (c.markers >= 2) s.marks++; if (c.markers >= 2 && c.qr) s.qr++; if (c.ticks) s.ticks++;
  sum.set(key, s);
};
for (const f of files) {
  const name = f.split(/[\\/]/).pop()!;
  if (/^ark4-/i.test(name)) { console.log(`${f}: skipped (page 4 of the print pack is scored by the layout-controls thread)`); continue; }
  const img = await ports.scans.images.decode(new Uint8Array(await readFile(f)), extname(f).toLowerCase());
  if (!img) { console.log(`${f}: could not open (send JPEG or PNG, not HEIC)`); continue; }
  const cells = await scorePhoto(scans, img, /^ark5-/i.test(name));
  console.log(`${f}: ` + cells.map((c) => `${c.code} ${c.markers >= 2 && c.qr ? "OK" : "FAIL"}(markers ${c.markers}/4${c.qr ? "" : ", no code"}${c.straightened && !c.ticks ? ", ticks wrong" : ""})`).join("  "));
  for (const c of cells) { add(`${c.code}\tall`, c); add(`${c.code}\t${cond(f)}`, c); }
}
console.log("\nvariant\tcondition\tidentified (>=2 markers + QR)\t>=2 markers\tticks right");
for (const [k, s] of [...sum.entries()].sort()) console.log(`${k}\t${s.qr}/${s.n}\t${s.marks}/${s.n}\t${s.ticks}/${s.n}`);
process.exit(0);
