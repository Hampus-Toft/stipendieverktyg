/**
 * # Self-check over the generated applications - Test
 *
 * **What it checks:** the gate of ADR 0014, stage 1. `checkApplication` runs,
 * with the Node adapters but without the paper-form reader (as on the page),
 * over every application in `test/support/applicationCases.ts`:
 * - a complete application is called complete, in both languages
 * - every defective application is not complete, and shows exactly the
 *   expected warnings with the expected result (no more, no fewer)
 *
 * The applications are made while the test runs: forms built from the test
 * definitions, filled in for invented people and signed with test certificates.
 */
import {
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createNodePorts } from "../../src/composition/node";
import { checkApplication, type SelfCheckReport } from "../../src/kernel/selfcheck/checkApplication";
import { buildTestProject } from "../support/applications";
import { CASES } from "../support/applicationCases";

describe("self-check over the generated applications", () => {
  const reports: Record<string, SelfCheckReport> = {};

  beforeAll(async () => {
    const project = await buildTestProject();
    const ports = { ...(await createNodePorts()), scans: undefined };
    for (const c of CASES) {
      const folder = join(project.dir, "inkommet", c.id);
      await mkdir(folder, { recursive: true });
      const files = [];
      for (const f of await c.files(project)) {
        await writeFile(join(folder, f.name), f.bytes);
        files.push({ path: join(folder, f.name), name: f.name });
      }
      reports[c.id] = await checkApplication(ports, project.index, files);
    }
  }, 120_000);

  it.each(CASES.map((c) => [c.id, c] as const))("gives the expected result for %s", (id, c) => {
    const r = reports[id];
    const found = r.items.filter((i) => i.warning).map((i) => [i.result, i.warning?.key]);
    expect(found.map((f) => f.join(" ")).sort(), id).toEqual(c.warnings.map((w) => w.join(" ")).sort());
    expect(r.complete, id).toBe(c.complete);
  });
});
