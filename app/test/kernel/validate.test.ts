/**
 * # Validation problems - Test
 *
 * **What it checks:** every problem `kernel/build/validate.ts` finds says
 * where it is (form and row, the form itself, or a scholarship) and which
 * property is wrong, so the form designer can show it on that row (#140).
 * Without a workbook `source`, messages count rows from 1.
 */
import { describe, expect, it } from "vitest";
import { validateDefinitions, type DefinitionProblem } from "../../src/kernel/build/validate";
import {
  SCHEMA_VERSION,
  type FormDefinitions,
  type FormRow,
} from "../../src/kernel/model/formDefinition";
import { translator } from "../../src/kernel/i18n/messages";
import { CATALOGS } from "../../src/locales/catalogs";

const t = translator(CATALOGS.en);

/** Definitions with one form `f` holding `rows`, and the given scholarship keys. */
function defsWith(rows: FormRow[], scholarshipKeys: string[] = [], witnesses = 0): FormDefinitions {
  return {
    schemaVersion: SCHEMA_VERSION,
    forms: [
      {
        id: "f",
        included: true,
        title: { sv: "F", en: "" },
        fileName: { sv: "F", en: "" },
        witnesses,
        certifiers: 0,
        requires: ["ladok_intyg", "okand"],
        labelWidth: 150,
        rows,
      },
    ],
    sharedTexts: [],
    scholarships: scholarshipKeys.map((key) => ({
      key,
      sv: key,
      en: "",
      requires: [],
      reminder: { sv: "", en: "" },
    })),
    documentKinds: [],
  };
}

/** A problem as place, property and English text, for easy comparison. */
const show = (p: DefinitionProblem) => ({ place: p.place, property: p.property, text: t(p.message) });

describe("definition problems", () => {
  it("are tied to their row and property, counting rows from 1 in the text", () => {
    const problems = validateDefinitions(defsWith([
      { type: "heading", text: { sv: "Rubrik", en: "" } },
      { type: "text", key: "namn" },
      { type: "digits", key: "namn" },
      { type: "choice", key: "Val" },
      { type: "witnesses" },
    ], ["bra", "Dålig"]));
    expect(problems.map(show)).toEqual([
      {
        place: { kind: "row", formId: "f", row: 2 },
        property: "maxLength",
        text: "f row 3: a Digits row needs Most characters (the number of boxes)",
      },
      {
        place: { kind: "row", formId: "f", row: 2 },
        property: "key",
        text: "f row 3: the field name 'namn' is already used on the form",
      },
      {
        place: { kind: "row", formId: "f", row: 3 },
        property: "key",
        text: "f row 4: the key 'Val' may only contain a–z, 0–9 and _",
      },
      {
        place: { kind: "row", formId: "f", row: 3 },
        property: "choices",
        text: "f row 4: this kind of row needs at least one option",
      },
      {
        place: { kind: "row", formId: "f", row: 4 },
        property: undefined,
        text: "f: the form has a Witnesses row, but its settings say 0 witnesses",
      },
      {
        place: { kind: "scholarship", index: 1 },
        property: "key",
        text: "Scholarships, item 2: the key 'Dålig' may only contain a–z, 0–9 and _",
      },
      {
        place: { kind: "form", formId: "f" },
        property: "requires",
        text: "f: Must be sent with it names 'okand', which is neither a document kind nor a form. Check the spelling, or add the kind under Document kinds.",
      },
    ]);
  });

  it("ties a missing witnesses row to the form, and reports a scholarship key once, not once per form", () => {
    const defs = defsWith([], ["Dålig"], 2);
    defs.forms.push({ ...defs.forms[0], id: "g", requires: [] });
    defs.forms[0].requires = [];
    const problems = validateDefinitions(defs);
    expect(problems.map((p) => p.place)).toEqual([
      { kind: "form", formId: "f" },
      { kind: "form", formId: "g" },
      { kind: "scholarship", index: 0 },
    ]);
    expect(problems[0].property).toBe("witnesses");
  });

  it("leaves out forms that are not built", () => {
    const defs = defsWith([{ type: "text" }]);
    defs.forms[0].included = false;
    expect(validateDefinitions(defs)).toEqual([]);
  });
});

describe("list keys", () => {
  it("ties malformed and repeated keys of every list to the item", () => {
    const defs = defsWith([], [
      "abc",
      "abc",
    ]);
    defs.forms[0].requires = [];
    defs.sharedTexts = [
      { key: "nation", sv: "GH", en: "" },
      { key: "Nation", sv: "GH", en: "" },
    ];
    defs.documentKinds = [
      {
        key: "ladok_intyg",
        sv: "Ladok",
        en: "",
        keywords: [],
        pdf: true,
      },
      {
        key: "ladok_intyg",
        sv: "Ladok",
        en: "",
        keywords: [],
        pdf: true,
      },
    ];
    expect(validateDefinitions(defs).map(show)).toEqual([
      {
        place: { kind: "scholarship", index: 1 },
        property: "key",
        text: "Scholarships, item 2: the key 'abc' is already used earlier in this list",
      },
      {
        place: { kind: "sharedText", index: 1 },
        property: "key",
        text: "Shared texts, item 2: the key 'Nation' may only contain a–z, 0–9 and _",
      },
      {
        place: { kind: "documentKind", index: 1 },
        property: "key",
        text: "Document kinds, item 2: the key 'ladok_intyg' is already used earlier in this list",
      },
    ]);
  });
});
