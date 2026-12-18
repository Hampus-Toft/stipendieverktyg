/**
 * # Shipped definitions files - Test
 *
 * **What it checks:** each `blanketter.json` in the repository (the nation's
 * at the root, the template a new project starts from in `app/resources/`,
 * and the test project's in `app/test/fixtures/`) holds exactly what its
 * `blankettdefinitioner.xlsx` beside it says, has no problems, and so builds
 * the same forms with the same version codes. It also checks that creating a
 * project with the form designer on writes both files.
 *
 * **When it fails:** a workbook was changed without its `blanketter.json`, or
 * the other way round. Until the workbooks are removed (#150), regenerate the
 * file with `npm run cli -- convert <folder>` after deleting it.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createNodeBuildPorts } from "../../src/composition/node";
import { convertWorkbook } from "../../src/kernel/build/convertWorkbook";
import { parseDefinitionsFile } from "../../src/kernel/build/definitionsFile";
import { validateDefinitions } from "../../src/kernel/build/validate";
import { createProject } from "../../src/kernel/project/createProject";
import { UserError } from "../../src/kernel/model/errors";
import { MemoryFileSystem } from "./fakes";

/** The folders that ship both files, from the `app` folder. */
const FOLDERS = [
  "..",
  "resources",
  join("test", "fixtures"),
];

/** The definitions without the workbook references, which are never saved. */
const withoutSources = (value: unknown) => JSON.parse(JSON.stringify(value, (key, v) => (key === "source" ? undefined : v)));

describe("shipped blanketter.json files", () => {
  for (const folder of FOLDERS) {
    it(`${folder}: matches its workbook and has no problems`, async () => {
      const root = join(__dirname, "..", "..", folder);
      const ports = await createNodeBuildPorts();
      const fromWorkbook = convertWorkbook(await ports.spreadsheet.readSheets(new Uint8Array(await readFile(join(root, "blankettdefinitioner.xlsx")))));
      const fromFile = parseDefinitionsFile(await readFile(join(root, "blanketter.json"), "utf8"));
      expect(fromFile).toEqual(withoutSources(fromWorkbook));
      expect(validateDefinitions(fromFile)).toEqual([]);
    });
  }
});

describe("createProject", () => {
  it("writes blanketter.json too when given, and never overwrites", async () => {
    const fs = new MemoryFileSystem();
    expect(await createProject(fs, "/p", new Uint8Array([1]), "{}\n")).toBe("/p/blanketter.json");
    expect(await fs.readTextFile("/p/blanketter.json")).toBe("{}\n");
    expect(fs.files.has("/p/blankettdefinitioner.xlsx")).toBe(true);
    await expect(createProject(fs, "/p", new Uint8Array([1]))).rejects.toThrow(UserError);

    const plain = new MemoryFileSystem();
    expect(await createProject(plain, "/q", new Uint8Array([1]))).toBe("/q/blankettdefinitioner.xlsx");
    expect(plain.files.has("/q/blanketter.json")).toBe(false);
    plain.files.set("/r/blanketter.json", new Uint8Array([123]));
    await expect(createProject(plain, "/r", new Uint8Array([1]))).rejects.toThrow(UserError);
  });
});
