/**
 * # Pinned layouts - Test
 *
 * **What it checks:** laying out the test forms gives exactly the same result
 * as before the layout engine read the typed model (ADR 0015, #139): the same
 * version code and the same layout, item for item, for every form in both
 * languages. The layout is compared through a short digest of everything the
 * engine returns.
 *
 * **When it fails:** a change moved, added or changed something on a form. If
 * that was intended (a layout change), check the forms by eye, then update the
 * pinned values below in the same change and say why in the commit message.
 * Moving a field changes the form's version code (see CLAUDE.md, invariants).
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createNodeBuildPorts } from "../../src/composition/node";
import { convertWorkbook } from "../../src/kernel/build/convertWorkbook";
import { FormLayout } from "../../src/kernel/build/layoutEngine";
import { validateForm } from "../../src/kernel/build/validate";
import { geometryHash } from "../../src/kernel/build/versionHash";

/** Version code and layout digest of each test form, recorded before #139. */
const PINNED: Record<string, [string, string]> = {
  "ansokan-sv": ["338a03", "2e69e0245029c74b"],
  "ansokan-en": ["6f66fb", "fa2872dca5ee7f80"],
  "sjalvdeklaration-sv": ["2ceb62", "e30152aeee2d6b02"],
  "sjalvdeklaration-en": ["a36d77", "d3f0fd761477a223"],
  "bevakning-sv": ["2440ec", "a0011424f4867559"],
  "bevakning-en": ["eb1b99", "72ba6ccd5f0696a0"],
  "bevakning_gs-sv": ["f2286c", "3e51f0014fda2956"],
  "bevakning_gs-en": ["14487f", "3a5f1a9462887865"],
  "ansokan_gss-sv": ["f73599", "bf774006eda36ff1"],
  "ansokan_gss-en": ["2970fa", "6aac00e164ef75b2"],
  "ansokan_rese-sv": ["e57da3", "a642af3f26934c68"],
  "ansokan_rese-en": ["32cf7b", "acf2ff3e39a08635"],
  "reseberattelse-sv": ["49ce5c", "4381fef27b548e87"],
  "reseberattelse-en": ["513cef", "de8d5b6cde8e313c"],
};

describe("pinned layouts of the test forms", () => {
  it("keep their version codes and every item on the page", async () => {
    const ports = await createNodeBuildPorts();
    const bytes = new Uint8Array(await readFile(join(__dirname, "..", "fixtures", "blankettdefinitioner.xlsx")));
    const defs = convertWorkbook(await ports.spreadsheet.readSheets(bytes));
    const found: Record<string, [string, string]> = {};
    for (const form of defs.forms) {
      expect(validateForm(form, defs.scholarships)).toEqual([]);
      for (const lang of ["sv", "en"] as const) {
        const first = new FormLayout(defs, form, lang, ports.metrics, ports.markers).build();
        const code = await geometryHash(ports.hasher, form.id, lang, first.fields);
        const r = new FormLayout(defs, form, lang, ports.metrics, ports.markers, { totalPages: 3, formHash: "abcdef" }).build();
        const digest = createHash("sha256")
          .update(JSON.stringify([
            r.document,
            r.fields,
            r.radioLabels,
            r.warnings,
            r.nWitness,
            r.nCert,
          ]))
          .digest("hex")
          .slice(0, 16);
        found[`${form.id}-${lang}`] = [code, digest];
      }
    }
    expect(found).toEqual(PINNED);
  });
});
