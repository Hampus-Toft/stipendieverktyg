/**
 * # Self-check page writer - Test
 *
 * **What it checks:** `kernel/build/selfCheckPage.ts` (ADR 0011, #91): the page
 * is written into `blanketter/sjalvkontroll/` as `index.html` with its assets,
 * the template index is embedded and cannot end the `<script>` block early, and
 * nothing is written when there is no page. That "Bygg blanketter" calls it is
 * checked in `kernel.test.ts` ("build forms").
 */
import { describe, expect, it } from "vitest";
import { embedTemplateIndex, writeSelfCheckPage } from "../../src/kernel/build/selfCheckPage";
import type { TemplateIndex } from "../../src/kernel/model/template";
import { MemoryFileSystem } from "./fakes";

const BLOCK = '<script type="application/json" id="template-index">{}</script>';
const bytes = (s: string) => new TextEncoder().encode(s);
const INDEX = { "ansokan-sv-abc123": { id: "ansokan", titel: "Ansökan </script> test" } } as unknown as TemplateIndex;

describe("embedTemplateIndex", () => {
  it("puts the index into the block, with every < escaped", () => {
    const html = embedTemplateIndex(`<head>${BLOCK}</head>`, INDEX);
    const json = html.match(/id="template-index">(.*?)<\/script>/)![1];
    expect(json).not.toContain("<");
    expect(JSON.parse(json)).toEqual(INDEX);
  });

  it("refuses a page without the block", () => {
    expect(() => embedTemplateIndex("<html></html>", INDEX)).toThrow(/template-index/);
  });
});

describe("writeSelfCheckPage", () => {
  it("writes the page as index.html, with its assets, into blanketter/sjalvkontroll", async () => {
    const fs = new MemoryFileSystem();
    const source = {
      files: async () => [
        { path: "selfcheck.html", data: bytes(BLOCK) },
        { path: "assets/selfcheck-1.js", data: bytes("js") },
      ],
    };
    expect(await writeSelfCheckPage(fs, source, "/p/blanketter", INDEX)).toBe("/p/blanketter/sjalvkontroll");
    expect([...fs.files.keys()].sort()).toEqual([
      "/p/blanketter/sjalvkontroll/assets/selfcheck-1.js",
      "/p/blanketter/sjalvkontroll/index.html",
    ]);
    expect(await fs.readTextFile("/p/blanketter/sjalvkontroll/index.html")).toContain('"ansokan-sv-abc123"');
  });

  it("writes nothing without a page", async () => {
    const fs = new MemoryFileSystem();
    expect(await writeSelfCheckPage(fs, undefined, "/p/blanketter", INDEX)).toBeNull();
    expect(await writeSelfCheckPage(fs, { files: async () => null }, "/p/blanketter", INDEX)).toBeNull();
    expect(fs.files.size).toBe(0);
  });
});
