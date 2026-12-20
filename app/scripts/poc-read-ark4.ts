// Throwaway PoC (#169): reads photos of test sheet 4 (a real application page with corner seals at 15 %)
// through the real importer path. Run with the same POC_* env as the build:
// POC_MARK_MM=6 POC_MARK_GREY=0.4706 POC_QR_GREY=0 POC_HALO_MM=2 npx tsx scripts/poc-read-ark4.ts <index.json> <photos...>
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { readScannedPage } from "../src/kernel/import/scans";
import { createNodePorts } from "../src/composition/node";
const [indexPath, ...files] = process.argv.slice(2);
const index = JSON.parse(await readFile(indexPath, "utf8"));
const expected: Record<string, string | boolean> = { svensk_medborgare: "ja", termin: "vt", stip_andberg: true, stip_wahlstrom: true };
const ports = await createNodePorts();
for (const f of files) {
  const img = await ports.scans!.images.decode(new Uint8Array(await readFile(f)), extname(f).toLowerCase());
  if (!img) { console.log(`${f}: could not open (JPEG or PNG, not HEIC)`); continue; }
  const r = await readScannedPage(ports.scans!, img, index);
  if (!r.entry) { console.log(`${f}: FAIL ${(r.note as { key?: string } | null)?.key ?? ""} (markers ${r.markersFound}/4)`); continue; }
  const wrong: string[] = [];
  for (const fld of r.entry.fields.filter((x: { page: number; kind: string }) => x.page === r.page && (x.kind === "check" || x.kind === "radio"))) {
    const want = expected[fld.name] ?? (fld.kind === "check" ? false : "");
    const got = r.values[fld.name] ?? (fld.kind === "check" ? false : "");
    if (fld.kind === "check" ? !!got !== want : String(got).toLowerCase() !== want) wrong.push(`${fld.name}=${String(got)}`);
  }
  console.log(`${f}: ${wrong.length ? "TICKS WRONG " + [...new Set(wrong)].join(", ") : "OK"} (markers ${r.markersFound}/4)`);
}
process.exit(0);
