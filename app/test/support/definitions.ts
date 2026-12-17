/**
 * # Test definitions - Test helper
 *
 * **What it does:** reads the test project's `blanketter.json`
 * (`test/fixtures/`), the form definitions most tests build from.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseDefinitionsFile } from "../../src/kernel/build/definitionsFile";
import type { FormDefinitions } from "../../src/kernel/model/formDefinition";

/** The test project's folder. */
export const FIXTURES = join(__dirname, "..", "fixtures");

/** Reads the test project's definitions; each call gives a fresh copy to change. */
export async function testDefinitions(): Promise<FormDefinitions> {
  return parseDefinitionsFile(await readFile(join(FIXTURES, "blanketter.json"), "utf8"));
}
