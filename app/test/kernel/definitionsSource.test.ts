/**
 * # Where the definitions come from - Test
 *
 * **What it checks:** with the form designer on, the build reads
 * `blanketter.json` when the project has one, and the workbook otherwise;
 * with it off, always the workbook. Saving and reading `blanketter.json` gives
 * back the same definitions, and building from it gives the same version codes
 * as building from the workbook it was converted from.
 */
import {
  copyFile,
  mkdtemp,
  readFile,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";
import { createNodeBuildPorts } from "../../src/composition/node";
import {
  buildForms,
  readDefinitions,
  saveDefinitions,
} from "../../src/kernel/build/buildForms";
import type { FormDefinitions } from "../../src/kernel/model/formDefinition";

/** The definitions without the workbook references, which are never saved. */
function withoutSources(defs: FormDefinitions): FormDefinitions {
  return JSON.parse(JSON.stringify(defs, (key, value) => (key === "source" ? undefined : value)));
}

describe("the definitions file", () => {
  let dir = "";
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "definitions-"));
    await copyFile(join(__dirname, "..", "fixtures", "blankettdefinitioner.xlsx"), join(dir, "blankettdefinitioner.xlsx"));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("is used only with the form designer on, and only when it exists", async () => {
    const ports = await createNodeBuildPorts();
    expect((await readDefinitions(ports, dir, true)).file).toBe("blankettdefinitioner.xlsx");
    const fromWorkbook = (await readDefinitions(ports, dir)).defs;
    const path = await saveDefinitions(ports, dir, fromWorkbook);
    expect(path).toBe(join(dir, "blanketter.json"));
    expect(await readFile(path, "utf8")).not.toContain("\"source\"");

    const read = await readDefinitions(ports, dir, true);
    expect(read.file).toBe("blanketter.json");
    expect(read.defs).toEqual(withoutSources(fromWorkbook));
    expect((await readDefinitions(ports, dir, false)).file).toBe("blankettdefinitioner.xlsx");
  });

  it("builds the same forms as the workbook, and follows changes saved to it", async () => {
    const ports = await createNodeBuildPorts();
    const fromWorkbook = await buildForms(ports, dir);
    const defs = (await readDefinitions(ports, dir)).defs;
    defs.forms.find((f) => f.id === "bevakning")!.fileName.sv = "Bevakning_ny";
    await saveDefinitions(ports, dir, defs);
    const fromFile = await buildForms(ports, dir, { useDefinitionsFile: true });
    expect(fromFile.built.map((b) => b.hash)).toEqual(fromWorkbook.built.map((b) => b.hash));
    expect(fromFile.built.map((b) => b.file)).toContain("Bevakning_ny.pdf");
    expect(fromWorkbook.built.map((b) => b.file)).not.toContain("Bevakning_ny.pdf");
  });
});
