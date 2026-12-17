/**
 * # Generated test applications - Development script
 *
 * **What it does:** writes the generated test set of ADR 0014 to a folder, one
 * subfolder per case, as an applicant would send them, plus a print pack and a
 * shot list for photographing printed applications:
 * - `<case>/…`: the files of each case in `test/support/applicationCases.ts`
 * - `print-pack.pdf`: the application forms to print and photograph
 * - `SHOTS.md`: what to photograph and how to name the photos
 *
 * Every person in it is invented, and every signature comes from a test
 * certificate made while the script runs, so the output may be shared freely.
 *
 * Run: `npx tsx scripts/make-test-applications.ts <output folder>`
 *
 * @packageDocumentation
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { PDFDocument } from "pdf-lib";
import { buildTestProject } from "../test/support/applications";
import { CASES } from "../test/support/applicationCases";

/** Cases whose application form goes in the print pack, in print order. */
const PRINTED = [
  "complete-sv",
  "complete-en",
  "witness-name-missing",
  "check-digit-wrong",
  "text-continues",
];

/** The conditions each printed page is photographed in. */
const SHOTS = [
  ["daylight-flat", "Daylight by a window, phone held straight above the page, portrait."],
  ["daylight-landscape", "Daylight, phone turned to landscape, page fills most of the picture."],
  ["lamp-angle", "Indoor lamp light, phone tilted about 30 degrees, from below the page."],
  ["dim-shadow", "Dim room light with the shadow of the phone or a hand across part of the page."],
  ["curled-table", "Page not flattened (folded once, then opened), on a patterned table, portrait."],
  ["far-small", "From about 60 cm, so the page fills only half of the picture."],
];

async function main(): Promise<void> {
  const out = resolve(process.argv[2] ?? "generated-applications");
  const project = await buildTestProject();
  const pack = await PDFDocument.create();
  const pages: string[] = [];

  for (const c of CASES) {
    const files = await c.files(project);
    await mkdir(join(out, c.id), { recursive: true });
    for (const f of files) await writeFile(join(out, c.id, f.name), f.bytes);
    if (!PRINTED.includes(c.id)) continue;
    const form = await PDFDocument.load(files[0].bytes);
    for (const page of await pack.copyPages(form, form.getPageIndices())) {
      pack.addPage(page);
      pages.push(`${c.id}, page ${pages.filter((p) => p.startsWith(`${c.id},`)).length + 1}`);
    }
  }

  await writeFile(join(out, "print-pack.pdf"), await pack.save());
  await writeFile(join(out, "SHOTS.md"), shotList(pages));
  console.log(`Wrote ${CASES.length} applications, print-pack.pdf (${pages.length} pages) and SHOTS.md to ${out}`);
}

/** The shot list: what to photograph, in which conditions, and how to name each photo. */
function shotList(pages: string[]): string {
  const lines = [
    "# Shot list for the printed test applications",
    "",
    "Print `print-pack.pdf` single-sided at 100 % (no \"fit to page\").",
    "Photograph every printed page in each condition below, with a phone camera.",
    "Name each photo `<page>_<condition>.jpg`, e.g. `p01_daylight-flat.jpg`.",
    "Turn off location in the camera (or remove it before sending): a photo can carry where it was taken.",
    "",
    "## Pages",
    "",
    ...pages.map((p, i) => `- p${String(i + 1).padStart(2, "0")}: ${p}`),
    "",
    "## Conditions",
    "",
    ...SHOTS.map(([id, what]) => `- \`${id}\`: ${what}`),
    "",
  ];
  return lines.join("\n");
}

await main();
