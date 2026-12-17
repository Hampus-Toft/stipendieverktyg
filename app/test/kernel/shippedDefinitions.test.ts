/**
 * # Shipped definitions files - Test
 *
 * **What it checks:** each `blanketter.json` in the repository (the nation's
 * at the root, the starting file of a new project in `app/resources/`, and the
 * test project's in `app/test/fixtures/`) can be read, has no problems, and is
 * saved in the app's own layout, so the designer's first save changes nothing
 * by itself. It also checks that creating a project writes the file and never
 * overwrites one.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseDefinitionsFile, serializeDefinitions } from "../../src/kernel/build/definitionsFile";
import { validateDefinitions } from "../../src/kernel/build/validate";
import { createProject } from "../../src/kernel/project/createProject";
import { UserError } from "../../src/kernel/model/errors";
import { MemoryFileSystem } from "./fakes";

/** The folders that ship a `blanketter.json`, from the `app` folder. */
const FOLDERS = [
  "..",
  "resources",
  join("test", "fixtures"),
];

describe("shipped blanketter.json files", () => {
  for (const folder of FOLDERS) {
    it(`${folder}: reads, has no problems, and is in the saved layout`, async () => {
      const text = await readFile(join(__dirname, "..", "..", folder, "blanketter.json"), "utf8");
      const defs = parseDefinitionsFile(text);
      expect(validateDefinitions(defs)).toEqual([]);
      expect(serializeDefinitions(defs)).toBe(text);
    });
  }
});

describe("createProject", () => {
  it("writes blanketter.json, and never overwrites it", async () => {
    const fs = new MemoryFileSystem();
    expect(await createProject(fs, "/p", "{}\n")).toBe("/p/blanketter.json");
    expect(await fs.readTextFile("/p/blanketter.json")).toBe("{}\n");
    await expect(createProject(fs, "/p", "{}\n")).rejects.toThrow(UserError);
  });
});
