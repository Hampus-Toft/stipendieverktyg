/**
 * # Row properties - Test
 *
 * **What it checks:** {@link ROW_PROPERTIES} names every property the layout
 * reads for each kind of row. The form designer shows only these properties
 * and drops the others when a row's kind changes, so a missing entry would
 * hide a setting from the user, or lose it.
 *
 * **How:** the test forms only use listed properties, and laying them out
 * with a value added for every unlisted property gives exactly the same forms.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createNodeBuildPorts } from "../../src/composition/node";
import { convertWorkbook } from "../../src/kernel/build/convertWorkbook";
import { FormLayout } from "../../src/kernel/build/layoutEngine";
import { ROW_PROPERTIES, type FormDefinitions, type FormRow } from "../../src/kernel/model/formDefinition";

/** Properties every row may have whatever its kind. */
const ALWAYS = new Set([
  "type",
  "note",
  "source",
]);

/** The properties of a row its kind does not list. */
function unlisted(row: FormRow): string[] {
  const listed = new Set<string>(ROW_PROPERTIES[row.type]);
  return Object.keys(row).filter((p) => !ALWAYS.has(p) && !listed.has(p));
}

/** The test forms, converted from the fixture workbook. */
async function testForms(): Promise<FormDefinitions> {
  const ports = await createNodeBuildPorts();
  const bytes = new Uint8Array(await readFile(join(__dirname, "..", "fixtures", "blankettdefinitioner.xlsx")));
  return convertWorkbook(await ports.spreadsheet.readSheets(bytes));
}

describe("ROW_PROPERTIES", () => {
  it("lists every property the test forms use", async () => {
    const defs = await testForms();
    const extra = defs.forms.flatMap((f) => f.rows.flatMap((row, i) => unlisted(row).map((p) => `${f.id} row ${i + 1} (${row.type}): ${p}`)));
    expect(extra).toEqual([]);
  });

  it("covers everything the layout reads: values in unlisted properties change nothing", async () => {
    const ports = await createNodeBuildPorts();
    const defs = await testForms();
    const padded: FormDefinitions = structuredClone(defs);
    for (const form of padded.forms) {
      for (const row of form.rows) {
        // give every unlisted property a value; the layout must ignore them
        const filled = row as unknown as Record<string, unknown>;
        for (const [p, value] of Object.entries(SAMPLE)) {
          if (!ROW_PROPERTIES[row.type].includes(p as never) && !(p in filled)) filled[p] = value;
        }
      }
    }
    for (const [i, form] of defs.forms.entries()) {
      for (const lang of ["sv", "en"] as const) {
        const before = new FormLayout(defs, form, lang, ports.metrics, ports.markers).build();
        const after = new FormLayout(padded, padded.forms[i], lang, ports.metrics, ports.markers).build();
        expect(after.document, `${form.id} ${lang}`).toEqual(before.document);
        expect(after.fields, `${form.id} ${lang}`).toEqual(before.fields);
      }
    }
  });
});

/** A value for each property, to put on rows whose kind does not use it. */
const SAMPLE: Record<string, unknown> = {
  key: "unused_key",
  help: { sv: "Oanvänd hjälp", en: "Unused help" },
  choices: [{ key: "a", sv: "A", en: "A" }],
  width: 40,
  columnWidths: [30, 70],
  lines: 7,
  columns: 4,
  height: 55,
  maxLength: 9,
  sameLine: true,
};
