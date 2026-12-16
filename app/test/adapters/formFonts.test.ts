/**
 * # Form fonts - Test
 *
 * **What it checks:** the font files for the forms (Noto Sans) are bundled and
 * load the Node way: three different TrueType files, one per style. The app's
 * way (`?url` in `composition/tauri.ts`) is checked by `npm run build`.
 */
import { describe, expect, it } from "vitest";
import { loadNodeFormFonts } from "../../src/composition/node";

describe("form fonts", () => {
  it("loads one TrueType file per style", async () => {
    const fonts = await loadNodeFormFonts();
    const styles = Object.keys(fonts).sort();
    expect(styles).toEqual(["bold", "italic", "regular"]);
    for (const bytes of Object.values(fonts)) {
      // every TrueType file starts with the version number 1.0 (00 01 00 00)
      expect(new DataView(bytes.buffer, bytes.byteOffset).getUint32(0)).toBe(0x00010000);
      expect(bytes.byteLength).toBeGreaterThan(100_000);
    }
    expect(new Set(Object.values(fonts).map((b) => b.byteLength)).size).toBe(3);
  });
});
