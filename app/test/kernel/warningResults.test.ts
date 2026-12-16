/**
 * # Warning results - Test
 *
 * **What it checks:** the self-check table in `kernel/selfcheck/warningResults.ts`
 * (ADR 0011, rule 5):
 * - every import warning (`import-log-warning-*` in `en.json`) has a row, or is a
 *   wrapper, so a new check cannot reach the self-check page without a decision
 * - the table names no warning that does not exist
 * - every applicant text exists, is a `selfcheck-page-warning-*` key, and uses only
 *   the placeholders of the warnings that point to it
 * - every applicant text points to the guidelines and the example application, and
 *   every *problem* text says the applicant may contact the committee
 *
 * That the texts exist in both languages is checked in `locales.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { placeholdersOf } from "../../src/kernel/i18n/messages";
import { WARNING_RESULTS, WRAPPER_WARNINGS } from "../../src/kernel/selfcheck/warningResults";
import { CATALOGS } from "../../src/locales/catalogs";

const en = CATALOGS.en;
const importWarnings = Object.keys(en).filter((k) => k.startsWith("import-log-warning-"));
const rows = Object.entries(WARNING_RESULTS);
const PHRASES = {
  en: { guide: "See the guidelines and the example application.", contact: "contact the scholarship committee" },
  sv: { guide: "Se riktlinjerna och exempelansökan.", contact: "kontakta stipendiekommittén" },
};

describe("self-check warning results", () => {
  it("every import warning has a result", () => {
    const missing = importWarnings.filter((k) => !(k in WARNING_RESULTS) && !WRAPPER_WARNINGS.includes(k));
    expect(missing).toEqual([]);
  });

  it("names only import warnings that exist", () => {
    const unknown = [...Object.keys(WARNING_RESULTS), ...WRAPPER_WARNINGS].filter((k) => !importWarnings.includes(k));
    expect(unknown).toEqual([]);
  });

  it("points every warning to an applicant text that exists", () => {
    const bad = rows.filter(([, row]) => !row.text.startsWith("selfcheck-page-warning-") || !(row.text in en)).map(([k]) => k);
    expect(bad).toEqual([]);
  });

  it("uses only placeholders the warning can fill in", () => {
    const bad = rows
      .filter(([key, row]) => placeholdersOf(en[row.text]).some((p) => !placeholdersOf(en[key]).includes(p)))
      .map(([k]) => k);
    expect(bad).toEqual([]);
  });

  it("says where to read more, and lets the applicant contact the committee about a problem", () => {
    for (const [lang, catalog] of Object.entries(CATALOGS)) {
      const { guide, contact } = PHRASES[lang as keyof typeof PHRASES];
      const noGuide = rows.filter(([, row]) => !catalog[row.text].includes(guide)).map(([k]) => `${lang} ${k}`);
      const noContact = rows.filter(([, row]) => row.result === "problem" && !catalog[row.text].includes(contact)).map(([k]) => `${lang} ${k}`);
      expect([...noGuide, ...noContact]).toEqual([]);
    }
  });
});
