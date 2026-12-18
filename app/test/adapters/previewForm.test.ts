/**
 * # Form preview - Test
 *
 * **What it checks:** `previewForm` (ADR 0015, rule 5, #141) builds one test
 * form in memory with the real adapters and draws its pages: A4-sized
 * pictures with ink on them and the same version code a build gives. A form
 * with problems returns the problems and no pages. It also measures how long
 * the largest test form takes, against the ADR's 300 ms goal in the app.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import {
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";
import { createNodePorts } from "../../src/composition/node";
import { convertWorkbook } from "../../src/kernel/build/convertWorkbook";
import { previewForm, type PreviewPorts } from "../../src/kernel/build/previewForm";
import type { FormDefinitions } from "../../src/kernel/model/formDefinition";
import { translator } from "../../src/kernel/i18n/messages";
import { CATALOGS } from "../../src/locales/catalogs";

let ports: PreviewPorts;
let defs: FormDefinitions;

beforeAll(async () => {
  const all = await createNodePorts();
  ports = all;
  const bytes = new Uint8Array(await readFile(join(__dirname, "..", "fixtures", "blankettdefinitioner.xlsx")));
  defs = convertWorkbook(await all.spreadsheet.readSheets(bytes));
});

/** A copy of the test definitions, to change in one test. */
const copy = (): FormDefinitions => structuredClone(defs);

describe("form preview", () => {
  it("draws every page of a form, with the version code a build gives", async () => {
    const preview = await previewForm(ports, defs, "ansokan", "sv");
    expect(preview.problems).toEqual([]);
    expect(preview.hash).toBe("338a03"); // as pinned in test/kernel/layoutPin.test.ts
    expect(preview.pages.length).toBeGreaterThan(1);
    for (const page of preview.pages) {
      expect([page.width, page.height]).toEqual([595, 841]);
      const ink = page.pixels.filter((p) => p < 128).length;
      expect(ink).toBeGreaterThan(1000);
    }
  });

  it("draws larger pictures at a larger scale, and leaves the scan marks out when asked", async () => {
    const [withMarks] = (await previewForm(ports, defs, "bevakning", "en", { scale: 2 })).pages;
    const [withoutMarks] = (await previewForm(ports, defs, "bevakning", "en", { scale: 2, scanMarks: false })).pages;
    expect([withMarks.width, withMarks.height]).toEqual([1190, 1683]);
    const ink = (img: typeof withMarks) => img.pixels.filter((p) => p < 128).length;
    expect(ink(withoutMarks)).toBeLessThan(ink(withMarks));
  });

  it("returns the problems and no pages for a form that cannot be built", async () => {
    const broken = copy();
    const form = broken.forms.find((f) => f.id === "ansokan")!;
    form.rows.find((r) => r.key === "telefon")!.key = "namn";
    const preview = await previewForm(ports, broken, "ansokan", "sv");
    expect(preview.pages).toEqual([]);
    expect(preview.problems.map((p) => [p.place, p.property])).toEqual([[{ kind: "row", formId: "ansokan", row: 10 }, "key"]]);
  });

  it("reports an unknown placeholder, which only the layout finds, as a problem of the form", async () => {
    const broken = copy();
    broken.forms[0].rows[0].text = { sv: "Hej {okand}", en: "" };
    const preview = await previewForm(ports, broken, broken.forms[0].id, "sv");
    expect(preview.pages).toEqual([]);
    expect(preview.problems.map((p) => translator(CATALOGS.en)(p.message))).toEqual([
      "ansokan row 2: unknown placeholder {okand} (not on the sheet Gemensamt)",
    ]);
  });

  it("previews the largest test form quickly", async () => {
    await previewForm(ports, defs, "ansokan", "sv"); // warm up fonts and pdf.js
    const start = performance.now();
    await previewForm(ports, defs, "ansokan", "sv");
    const ms = performance.now() - start;
    console.log(`preview of ansokan (sv): ${ms.toFixed(0)} ms`);
    // The goal is 300 ms in the app (ADR 0015). Test machines vary, so only a generous bound fails the test.
    expect(ms).toBeLessThan(3000);
  });
});
