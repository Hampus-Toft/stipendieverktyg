/**
 * # Messages and translation - Test
 *
 * **What it checks:** `translate()` fills placeholders, translates nested
 * messages, and shows the key when a text is missing.
 */
import { describe, expect, it } from "vitest";
import {
  KEY_PATTERN,
  msg,
  placeholdersOf,
  translate,
  translator,
} from "../../src/kernel/i18n/messages";

const catalog = {
  "common-dialog-error-fileOpen": "{file} is open. Close it and try again.",
  "import-log-warning-signature": "signature by {name}: {status}",
  "import-workbook-text-signatureInvalid": "INVALID",
};

describe("translate", () => {
  it("fills in placeholders", () => {
    expect(translate(catalog, "common-dialog-error-fileOpen", { file: "a.xlsx" })).toBe("a.xlsx is open. Close it and try again.");
  });
  it("translates messages used as values", () => {
    const m = msg("import-log-warning-signature", { name: "Bo", status: msg("import-workbook-text-signatureInvalid") });
    expect(translate(catalog, m)).toBe("signature by Bo: INVALID");
  });
  it("joins lists with a semicolon", () => {
    const m = msg("import-log-warning-signature", { name: ["a", msg("import-workbook-text-signatureInvalid")], status: "x" });
    expect(translate(catalog, m)).toBe("signature by a; INVALID: x");
  });
  it("shows the key for a missing text and keeps unknown placeholders", () => {
    expect(translate(catalog, "build-main-button-missing")).toBe("build-main-button-missing");
    expect(translate(catalog, "common-dialog-error-fileOpen")).toBe("{file} is open. Close it and try again.");
  });
  it("passes plain strings through a translator", () => {
    const t = translator(catalog);
    expect(t("Anna")).toBe("Anna");
    expect(t(msg("import-workbook-text-signatureInvalid"))).toBe("INVALID");
  });
  it("knows the key format and placeholders", () => {
    expect(KEY_PATTERN.test("build-main-button-buildForms")).toBe(true);
    expect(KEY_PATTERN.test("build-main-buildForms")).toBe(false);
    expect(KEY_PATTERN.test("build-main-button-build_forms")).toBe(false);
    expect(placeholdersOf("{b} and {a}")).toEqual(["a", "b"]);
  });
});
