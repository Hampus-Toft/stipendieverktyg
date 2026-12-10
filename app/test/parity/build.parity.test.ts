/**
 * # Build parity with the Python tool - Test
 *
 * **What it checks:** from the same `blankettdefinitioner.xlsx`, this app produces
 * the same form version codes and puts every field in exactly the same place
 * as the original Python tool (reference output in `test/fixtures/reference`).
 *
 * **Why it matters:** forms already handed out keep their version code and can
 * still be read. If this fails after a change to the layout, the change moved a field.
 */
import { mkdtemp, copyFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, beforeAll } from "vitest";
import { buildForms } from "../../src/kernel/build/buildForms";
import type { TemplateIndex } from "../../src/kernel/model/template";
import { createNodeBuildPorts } from "../../src/composition/node";
import { FixedClock } from "../../src/adapters/system/SystemClock";

const FIX = join(__dirname, "..", "fixtures");

describe("build parity with the Python prototype", () => {
  let index: TemplateIndex;
  let python: TemplateIndex;
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "build-"));
    await copyFile(join(FIX, "blankettdefinitioner.xlsx"), join(dir, "blankettdefinitioner.xlsx"));
    const ports = { ...createNodeBuildPorts(), clock: new FixedClock(new Date(2026, 11, 8, 22, 0)) };
    await buildForms(ports, dir);
    index = JSON.parse(await readFile(join(dir, "mallar", "index.json"), "utf8"));
    python = JSON.parse(await readFile(join(FIX, "reference", "python-index.json"), "utf8"));
  });

  it("produces the same template ids (version hashes)", () => {
    expect(Object.keys(index).sort()).toEqual(Object.keys(python).sort());
  });

  it("places every field exactly where the Python tool did", () => {
    for (const [tid, ref] of Object.entries(python)) {
      const ours = index[tid];
      expect(ours, tid).toBeDefined();
      expect(ours.fields, tid).toEqual(ref.fields);
      expect(ours.radio_labels, tid).toEqual(ref.radio_labels);
      expect([ours.vittnen, ours.intygare, ours.kraver, ours.titel], tid).toEqual([ref.vittnen, ref.intygare, ref.kraver, ref.titel]);
    }
  });
});
