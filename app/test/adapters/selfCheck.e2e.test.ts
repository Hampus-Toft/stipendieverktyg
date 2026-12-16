/**
 * # Self-check over the sample applications - Test
 *
 * **What it checks:** `checkApplication` (ADR 0011, rule 4) over every sample in
 * `test/fixtures/exempel/HT26/inkommet/`, with the Node adapters but without the
 * paper-form reader, as the self-check page will run:
 * - every sample has a known defect, so none is "complete", and each defect is
 *   reported with the expected result
 * - the warnings behind the items are exactly the desktop import's warnings for
 *   the same folder (with the paper-form reader), so the page and the committee
 *   cannot disagree
 * - the answer is the same when the files are read as dropped browser files
 *   (`BrowserFileListFileSystem`), as on the page
 *
 * A complete application is tested with made-up reports in
 * `test/kernel/checkApplication.test.ts`.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";
import { createNodePorts } from "../../src/composition/node";
import { BrowserFileListFileSystem } from "../../src/adapters/browser/BrowserFileListFileSystem";
import { summariseApplicant } from "../../src/kernel/import/applicant";
import { inspectFile, type FileRef } from "../../src/kernel/import/inspectFile";
import type { TemplateIndex } from "../../src/kernel/model/template";
import type { AllPorts } from "../../src/kernel/ports";
import {
  checkApplication,
  selfCheckItemsOf,
  type SelfCheckReport,
} from "../../src/kernel/selfcheck/checkApplication";

const FIX = join(__dirname, "..", "fixtures");
const INBOX = join(FIX, "exempel", "HT26", "inkommet");

/** Each sample folder and a defect the page must report, with its result. */
const DEFECTS: Record<string, [string, string][]> = {
  Andersson_Anna: [["couldNotConfirm", "import-log-warning-witnessNotSigned"]],
  Andersson_Anna_bevakning: [["problem", "import-log-warning-noPersonalNumberOrBirthDate"]],
  Berg_Erik: [
    ["problem", "import-log-warning-tooFewSignatures"],
    ["problem", "import-log-warning-personalNumberDate"],
  ],
  Ek_Hanna: [["problem", "import-log-warning-notSignedStillFillable"]],
};

async function filesIn(folder: string): Promise<FileRef[]> {
  const names = (await readdir(join(INBOX, folder))).sort();
  return names.map((name) => ({ path: join(INBOX, folder, name), name }));
}

describe("self-check over the sample applications", () => {
  let ports: AllPorts;
  let index: TemplateIndex;
  const reports: Record<string, SelfCheckReport> = {};

  beforeAll(async () => {
    ports = await createNodePorts();
    index = JSON.parse(await readFile(join(FIX, "mallar", "index.json"), "utf8"));
    const withoutPaper = { ...ports, scans: undefined };
    for (const folder of await readdir(INBOX)) reports[folder] = await checkApplication(withoutPaper, index, await filesIn(folder));
  }, 60_000);

  it("has a test for every sample folder", () => {
    expect(Object.keys(reports).sort()).toEqual(Object.keys(DEFECTS).sort());
  });

  it("calls no sample with a known defect complete, and reports the defect", () => {
    for (const [folder, defects] of Object.entries(DEFECTS)) {
      const r = reports[folder];
      expect(r.complete, folder).toBe(false);
      const found = r.items.map((i) => [i.result, i.warning?.key]);
      for (const d of defects) expect(found, folder).toContainEqual(d);
    }
  });

  it("gives the same warnings as the desktop import", async () => {
    for (const folder of Object.keys(DEFECTS)) {
      const files = [];
      for (const f of await filesIn(folder)) files.push(await inspectFile(ports, index, f));
      const desktop = summariseApplicant(folder, files).warnings.flatMap((w) => selfCheckItemsOf(w));
      const page = reports[folder].items.filter((i) => i.warning);
      const key = (i: { about: string | null; warning: unknown }) => JSON.stringify([i.about, i.warning]);
      expect(page.map(key).sort(), folder).toEqual(desktop.map(key).sort());
    }
  });

  it("gives the same answer for files dropped in a browser", async () => {
    for (const folder of Object.keys(DEFECTS)) {
      const dropped = [];
      for (const f of await filesIn(folder)) dropped.push(new File([await readFile(f.path)], f.name));
      const fs = new BrowserFileListFileSystem(dropped);
      const r = await checkApplication({ ...ports, fs, scans: undefined }, index, fs.list());
      expect(r.complete, folder).toBe(reports[folder].complete);
      expect(r.items.map((i) => i.warning), folder).toEqual(reports[folder].items.map((i) => i.warning));
    }
  });
});
