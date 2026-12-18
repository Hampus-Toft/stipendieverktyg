/**
 * # Definitions file - Test
 *
 * **What it checks:** reading and writing `blanketter.json`
 * (`kernel/build/definitionsFile.ts`, ADR 0015): a round trip keeps every
 * property, the text written is stable and ordered, absent optional
 * properties get their defaults, and every kind of wrong value is rejected
 * with a message that names the place.
 */
import { describe, expect, it } from "vitest";
import { parseDefinitionsFile, serializeDefinitions } from "../../src/kernel/build/definitionsFile";
import { SCHEMA_VERSION, type FormDefinitions } from "../../src/kernel/model/formDefinition";
import { DefinitionError } from "../../src/kernel/model/errors";
import { translator } from "../../src/kernel/i18n/messages";
import { CATALOGS } from "../../src/locales/catalogs";

const t = translator(CATALOGS.en);

/** Definitions using every kind of property at least once. */
function sample(): FormDefinitions {
  return {
    schemaVersion: SCHEMA_VERSION,
    forms: [
      {
        id: "ansokan",
        included: true,
        title: { sv: "Ansökan", en: "Application" },
        fileName: { sv: "Ansokan", en: "Application" },
        witnesses: 2,
        certifiers: 0,
        requires: ["ladok_intyg"],
        labelWidth: 150,
        rows: [
          { type: "heading", text: { sv: "Personuppgifter", en: "Personal details" } },
          {
            type: "text",
            key: "namn",
            text: { sv: "Namn", en: "" },
            width: 40,
            note: "för testet",
          },
          {
            type: "digits",
            key: "termin_ar",
            text: { sv: "år", en: "year" },
            maxLength: 4,
            sameLine: true,
          },
          {
            type: "choice",
            key: "termin",
            text: { sv: "Termin", en: "Semester" },
            help: { sv: "Välj en", en: "Pick one" },
            choices: [
              { key: "ht", sv: "HT", en: "Autumn" },
              { key: "vt", sv: "VT", en: "Spring" },
            ],
          },
          {
            type: "table",
            key: "innehav",
            choices: [
              { key: "namn", sv: "Stipendium", en: "Scholarship" },
              { key: "kr", sv: "Kr", en: "SEK" },
            ],
            columnWidths: [70, 30],
            lines: 3,
          },
          { type: "scholarshipList", columns: 2 },
          { type: "space", height: 12.5 },
          { type: "witnesses", text: { sv: "Vi intygar", en: "We certify" } },
        ],
      },
    ],
    sharedTexts: [
      {
        key: "nation",
        sv: "Nationen",
        en: "The nation",
        note: "namnet",
      },
    ],
    scholarships: [
      {
        key: "gefle",
        sv: "Gefle",
        en: "",
        requires: [],
        reminder: { sv: "Bifoga", en: "" },
      },
    ],
    documentKinds: [
      {
        key: "ladok_intyg",
        sv: "Intyg från Ladok",
        en: "Ladok transcript",
        keywords: ["Ladok"],
        pdf: true,
      },
    ],
  };
}

/** The English message of the `DefinitionError` that reading `text` throws. */
function errorOf(text: string): string {
  try {
    parseDefinitionsFile(text);
  } catch (e) {
    expect(e).toBeInstanceOf(DefinitionError);
    return (e as DefinitionError).toText(t);
  }
  throw new Error("expected a DefinitionError");
}

/** The sample as JSON, changed by `edit` first. */
function edited(edit: (json: any) => void): string {
  const json = JSON.parse(serializeDefinitions(sample()));
  edit(json);
  return JSON.stringify(json);
}

describe("blanketter.json", () => {
  it("reads back exactly what it wrote", () => {
    const text = serializeDefinitions(sample());
    expect(parseDefinitionsFile(text)).toEqual(sample());
    expect(serializeDefinitions(parseDefinitionsFile(text))).toBe(text);
  });

  it("writes two-space indented JSON with a final line break and properties in a fixed order", () => {
    const defs = sample();
    // the same row with its properties given in another order is written the same way
    defs.forms[0].rows[1] = {
      note: "för testet",
      width: 40,
      text: { en: "", sv: "Namn" },
      key: "namn",
      type: "text",
    };
    const text = serializeDefinitions(defs);
    expect(text).toBe(serializeDefinitions(sample()));
    expect(text.endsWith("}\n")).toBe(true);
    expect(text.split("\n")[1]).toBe('  "schemaVersion": 1,');
    expect(Object.keys(JSON.parse(text).forms[0])).toEqual([
      "id",
      "included",
      "title",
      "fileName",
      "witnesses",
      "certifiers",
      "requires",
      "labelWidth",
      "rows",
    ]);
  });

  it("leaves out optional properties that are absent, false or empty", () => {
    const defs = sample();
    defs.forms[0].rows[1] = {
      type: "text",
      key: "namn",
      text: { sv: "Namn", en: "" },
      sameLine: false,
      note: "",
    };
    const row = JSON.parse(serializeDefinitions(defs)).forms[0].rows[1];
    expect(Object.keys(row)).toEqual([
      "type",
      "key",
      "text",
    ]);
  });

  it("fills in defaults for properties a hand-written file leaves out", () => {
    const defs = parseDefinitionsFile(JSON.stringify({
      schemaVersion: 1,
      forms: [{ id: "f", title: { sv: "Titel" }, fileName: { sv: "Fil" } }],
    }));
    expect(defs).toEqual({
      schemaVersion: 1,
      forms: [
        {
          id: "f",
          included: true,
          title: { sv: "Titel", en: "" },
          fileName: { sv: "Fil", en: "" },
          witnesses: 0,
          certifiers: 0,
          requires: [],
          labelWidth: 150,
          rows: [],
        },
      ],
      sharedTexts: [],
      scholarships: [],
      documentKinds: [],
    });
  });

  it("rejects text that is not JSON", () => {
    expect(errorOf("{ forms: [")).toMatch(/^blanketter\.json cannot be read: it is not valid JSON/);
  });

  it("rejects a file written for a newer format", () => {
    expect(errorOf(edited((j) => { j.schemaVersion = SCHEMA_VERSION + 1; }))).toContain("newer version of the app (format 2)");
  });

  it("names the form and the row (counted from 1) of a wrong value", () => {
    expect(errorOf(edited((j) => { j.forms[0].rows[5].type = "feild"; })))
      .toBe("blanketter.json, forms/ansokan/rows/6/type: feild is not a kind of row the app knows.");
    expect(errorOf(edited((j) => { j.forms[0].rows[2].maxLength = "4"; })))
      .toBe("blanketter.json, forms/ansokan/rows/3/maxLength: should be a number.");
    expect(errorOf(edited((j) => { j.forms[0].rows[2].maxLength = 4.5; })))
      .toBe("blanketter.json, forms/ansokan/rows/3/maxLength: should be a whole number, 0 or more.");
    expect(errorOf(edited((j) => { j.forms[0].rows[2].sameLine = "x"; })))
      .toBe("blanketter.json, forms/ansokan/rows/3/sameLine: should be true or false.");
    expect(errorOf(edited((j) => { j.forms[0].rows[3].choices[1].sv = 5; })))
      .toBe("blanketter.json, forms/ansokan/rows/4/choices/2/sv: should be a text in quotation marks.");
    expect(errorOf(edited((j) => { j.forms[0].rows[4].columnWidths = 70; })))
      .toBe("blanketter.json, forms/ansokan/rows/5/columnWidths: should be a list in square brackets [ ].");
    expect(errorOf(edited((j) => { j.forms[0].rows[0] = "heading"; })))
      .toBe("blanketter.json, forms/ansokan/rows/1: should be a group of properties in braces { }.");
  });

  it("rejects a misspelled or missing property instead of ignoring it", () => {
    expect(errorOf(edited((j) => { j.forms[0].rows[2].maxLenght = 4; })))
      .toBe("blanketter.json, forms/ansokan/rows/3/maxLenght: is not a property the app knows. Check the spelling.");
    expect(errorOf(edited((j) => { delete j.forms[0].title; })))
      .toBe("blanketter.json, forms/ansokan/title: is missing.");
    expect(errorOf(edited((j) => { delete j.sharedTexts[0].key; })))
      .toBe("blanketter.json, sharedTexts/1/key: is missing.");
  });
});
