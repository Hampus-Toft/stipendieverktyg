/**
 * # Security rules - Test
 *
 * **What it checks:** that the app never uses the parts of a library that a
 * security audit marked as unsafe. Each rule below is an accepted advisory
 * in `docs/reference/accepted-advisories.md`, under the policy in
 * `docs/explanation/decisions/0005-dependency-security-policy.md`.
 *
 * - **ExcelJS sheet protection.** The browser build of ExcelJS that the
 *   desktop app ships contains old copies of crypto libraries (for example
 *   `elliptic`, `pbkdf2`, `sha.js`) with known security problems. That code
 *   only runs when a worksheet is password-protected (`protect()` /
 *   `unprotect()`). The app never does that, and this test keeps it that way.
 *   Only the ExcelJS adapter may import `exceljs` at all.
 *
 * If this test fails, do not silence it: read those two files first. Password
 * protection would need a different, maintained library behind the
 * `ReviewWorkbookStore` port.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import {
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "..");

/** Every TypeScript file under the given folders. */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".ts") ? [p] : [];
  });
}

const shown = (f: string) => relative(ROOT, f).split(sep).join("/");
const code = ["src", "scripts"].flatMap((d) => files(join(ROOT, d)));

describe("security rules", () => {
  it("only the ExcelJS adapter imports exceljs", () => {
    const bad = code
      .filter((f) => /from\s+["']exceljs["']|import\(\s*["']exceljs["']|require\(\s*["']exceljs["']/.test(readFileSync(f, "utf8")))
      .map(shown)
      .filter((f) => !f.startsWith("src/adapters/exceljs/"));
    expect(bad).toEqual([]);
  });

  it("never uses ExcelJS sheet protection (it runs vulnerable bundled crypto)", () => {
    const bad = files(join(ROOT, "src", "adapters", "exceljs"))
      .filter((f) => /\.(un)?protect\s*\(|sheetProtection|Encryptor/.test(readFileSync(f, "utf8")))
      .map(shown);
    expect(bad).toEqual([]);
  });
});
