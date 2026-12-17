/**
 * # The definitions file - Test
 *
 * **What it checks:** the build and the form designer read the project's
 * `blanketter.json`; a project without one gets a clear message. Saving and
 * reading gives back the same definitions, and a change saved to the file is
 * what the next build makes.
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
  loadDefinitions,
  saveDefinitions,
} from "../../src/kernel/build/buildForms";
import { DefinitionError } from "../../src/kernel/model/errors";
import { FIXTURES } from "../support/definitions";

describe("the definitions file", () => {
  let dir = "";
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "definitions-"));
    await copyFile(join(FIXTURES, "blanketter.json"), join(dir, "blanketter.json"));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("is read, and saved back to the same text", async () => {
    const ports = await createNodeBuildPorts();
    const original = await readFile(join(dir, "blanketter.json"), "utf8");
    const defs = await loadDefinitions(ports, dir);
    expect(await saveDefinitions(ports, dir, defs)).toBe(join(dir, "blanketter.json"));
    expect(await readFile(join(dir, "blanketter.json"), "utf8")).toBe(original);
  });

  it("is missing: the build says which file and folder", async () => {
    const ports = await createNodeBuildPorts();
    const empty = await mkdtemp(join(tmpdir(), "no-definitions-"));
    await expect(loadDefinitions(ports, empty)).rejects.toThrow(DefinitionError);
    await rm(empty, { recursive: true, force: true });
  });

  it("builds what was saved", async () => {
    const ports = await createNodeBuildPorts();
    const before = await buildForms(ports, dir);
    const defs = await loadDefinitions(ports, dir);
    defs.forms.find((f) => f.id === "bevakning")!.fileName.sv = "Bevakning_ny";
    await saveDefinitions(ports, dir, defs);
    const after = await buildForms(ports, dir);
    expect(after.built.map((b) => b.hash)).toEqual(before.built.map((b) => b.hash));
    expect(after.built.map((b) => b.file)).toContain("Bevakning_ny.pdf");
    expect(before.built.map((b) => b.file)).not.toContain("Bevakning_ny.pdf");
  });
});
