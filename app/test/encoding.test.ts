/**
 * # File encoding - Test
 *
 * **What it checks:** every text file of the app is saved as UTF-8: the code in
 * `src`, `test` and `scripts`, the translation catalogs, `index.html` and the
 * config files. Letters such as å, ä and ö may be written as themselves.
 *
 * **Why:** a file saved in another encoding (Windows-1252 from an old editor,
 * UTF-16 from PowerShell 5) silently turns `ä` into two wrong letters or `?`,
 * in the window and in the PDFs. This test fails on such a file and names it, so the mistake
 * is caught before it ships. Decided in ADR 0007
 * (`docs/explanation/decisions/0007-utf8-source-files.md`).
 *
 * **What fails:**
 * - bytes that are not valid UTF-8 (the file was saved in another encoding)
 * - a byte order mark at the start (some Windows tools add one; Vite and JSON do not want it)
 * - the replacement character U+FFFD (a conversion already lost a letter)
 * - U+00C3 followed by a character from U+0080 to U+00BF, which is how a UTF-8 letter
 *   looks after it was read as Windows-1252 and saved again (`ä` becomes `\u00c3\u00a4`)
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");
const UTF8 = new TextDecoder("utf-8", { fatal: true });
const MOJIBAKE = /\u00c3[\u0080-\u00bf]/;

function files(dir: string, ext: string[]): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p, ext) : ext.some((e) => p.endsWith(e)) ? [p] : [];
  });
}

/**
 * Says what is wrong with a file's encoding.
 * @param bytes - the file's contents
 * @returns a short description of the first problem, or `undefined` when the file is clean UTF-8
 */
function encodingProblem(bytes: Uint8Array): string | undefined {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return "starts with a byte order mark";
  let text: string;
  try {
    text = UTF8.decode(bytes);
  } catch {
    return "is not valid UTF-8";
  }
  const lines = text.split("\n");
  const i = lines.findIndex((l) => l.includes("\ufffd") || MOJIBAKE.test(l));
  return i < 0 ? undefined : `line ${i + 1} has a garbled letter`;
}

describe("source files", () => {
  it("are saved as UTF-8", () => {
    const sources = [
      ...files(join(ROOT, "src"), [
        ".ts",
        ".css",
        ".html",
        ".json",
      ]),
      ...files(join(ROOT, "test"), [".ts"]).filter((f) => !f.includes(join("test", "fixtures"))),
      ...files(join(ROOT, "scripts"), [".ts", ".cjs", ".mjs"]),
      join(ROOT, "index.html"),
      join(ROOT, "vite.config.ts"),
      join(ROOT, "vitest.config.ts"),
      join(ROOT, "package.json"),
    ];
    const bad = sources.flatMap((f) => {
      const problem = encodingProblem(readFileSync(f));
      return problem ? [`${relative(ROOT, f)} ${problem}`] : [];
    });
    expect(bad).toEqual([]);
  });

  it("recognises a file saved in the wrong encoding", () => {
    expect(encodingProblem(new TextEncoder().encode("Göran"))).toBeUndefined();
    expect(encodingProblem(new Uint8Array([0x47, 0xf6, 0x72]))).toBe("is not valid UTF-8"); // Windows-1252
    expect(encodingProblem(new Uint8Array([
      0xef,
      0xbb,
      0xbf,
      0x41,
    ]))).toBe("starts with a byte order mark");
    expect(encodingProblem(new TextEncoder().encode("x\nG\u00c3\u00b6ran"))).toBe("line 2 has a garbled letter");
  });
});
