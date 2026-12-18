/**
 * # Workbook conversion - Test
 *
 * **What it checks:** `kernel/build/convertWorkbook.ts` (ADR 0015, rule 7)
 * turns the test definitions workbook into the model without losing anything:
 * every form, row type, choice, number, shared text, scholarship and document
 * kind arrives, and the result survives a trip through `blanketter.json`.
 * Wrong cells are reported with their sheet and row.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";
import { createNodeBuildPorts } from "../../src/composition/node";
import { convertWorkbook, ROW_TYPE_NAMES } from "../../src/kernel/build/convertWorkbook";
import { parseDefinitionsFile, serializeDefinitions } from "../../src/kernel/build/definitionsFile";
import { TYPES } from "../../src/kernel/build/validate";
import { ROW_TYPES, type FormDefinitions } from "../../src/kernel/model/formDefinition";
import type { SheetData } from "../../src/kernel/ports";
import { DefinitionError } from "../../src/kernel/model/errors";
import { translator } from "../../src/kernel/i18n/messages";
import { CATALOGS } from "../../src/locales/catalogs";

const t = translator(CATALOGS.en);
let defs: FormDefinitions;

beforeAll(async () => {
  const ports = await createNodeBuildPorts();
  const bytes = new Uint8Array(await readFile(join(__dirname, "..", "fixtures", "blankettdefinitioner.xlsx")));
  defs = convertWorkbook(await ports.spreadsheet.readSheets(bytes));
});

/** A minimal workbook with one form whose sheet has `formRows`, each given as heading -> cell. */
function workbook(formRows: Record<string, string>[]): SheetData[] {
  const head = [
    "typ",
    "nyckel",
    "svenska",
    "english",
    "val_svenska",
    "val_english",
    "delnycklar",
    "bredd",
    "rader",
  ];
  return [
    { name: "Blanketter", rows: [["id", "titel_svenska"], ["test", "Test"]] },
    { name: "Gemensamt", rows: [["nyckel", "svenska", "english"]] },
    { name: "Stipendier", rows: [["nyckel", "svenska", "english"]] },
    { name: "test", rows: [head, ...formRows.map((r) => head.map((h) => r[h] ?? ""))] },
  ];
}

/** The English message of the `DefinitionError` that converting `sheets` throws. */
function errorOf(sheets: SheetData[]): string {
  try {
    convertWorkbook(sheets);
  } catch (e) {
    expect(e).toBeInstanceOf(DefinitionError);
    return (e as DefinitionError).toText(t);
  }
  throw new Error("expected a DefinitionError");
}

describe("converting the definitions workbook", () => {
  it("has a model name for every row type the workbook knows, and no more", () => {
    expect(Object.keys(ROW_TYPE_NAMES).sort()).toEqual([...TYPES].sort());
    expect(Object.values(ROW_TYPE_NAMES).sort()).toEqual([...ROW_TYPES].sort());
  });

  it("keeps every form with its settings", () => {
    expect(defs.forms.map((f) => f.id)).toEqual([
      "ansokan",
      "sjalvdeklaration",
      "bevakning",
      "bevakning_gs",
      "ansokan_gss",
      "ansokan_rese",
      "reseberattelse",
    ]);
    const { rows, ...settings } = defs.forms[0];
    expect(settings).toEqual({
      id: "ansokan",
      included: true,
      title: { sv: "Ansökan nationsstipendium", en: "Scholarship application" },
      fileName: { sv: "GH-Stipendieansokan", en: "GH-Scholarship-Application" },
      witnesses: 2,
      certifiers: 0,
      requires: ["sjalvdeklaration", "ladok_intyg"],
      labelWidth: 150,
    });
    expect(rows).toHaveLength(65);
  });

  it("converts every kind of cell in a row", () => {
    const rows = defs.forms[0].rows;
    expect(rows.find((r) => r.key === "personnummer")).toEqual({
      type: "digits",
      key: "personnummer",
      text: { sv: "Personnummer eller samordningsnummer", en: "Swedish personal identity or coordination number" },
      help: { sv: "ÅÅÅÅMMDDNNNN", en: "YYYYMMDDNNNN" },
      maxLength: 12,
    });
    expect(rows.find((r) => r.key === "medborgarskap")).toMatchObject({ type: "text", sameLine: true });
    expect(rows.find((r) => r.key === "telefon")).toMatchObject({ width: 40 });
    expect(rows.find((r) => r.key === "niva")?.choices).toEqual([
      { key: "grund", sv: "Grundnivå", en: "Basic" },
      { key: "avancerad", sv: "Avancerad nivå", en: "Advanced" },
      { key: "forskar", sv: "Forskarnivå", en: "Doctoral" },
    ]);
    expect(rows.find((r) => r.key === "innehav")).toMatchObject({
      type: "table",
      columnWidths: [
        46,
        18,
        18,
        18,
      ],
      lines: 3,
    });
    expect(rows.find((r) => r.type === "columnHeadings")).toEqual({
      type: "columnHeadings",
      choices: [
        { key: "", sv: "Uppsala universitet", en: "Uppsala University" },
        { key: "", sv: "Andra lärosäten", en: "Other universities" },
      ],
      columnWidths: [30, 30],
    });
    expect(rows.find((r) => r.type === "scholarshipList")).toEqual({ type: "scholarshipList", columns: 2 });
    expect(rows.find((r) => r.key === "andra_meriter")).toMatchObject({ type: "multiline", lines: 4 });
  });

  it("keeps shared texts, scholarships and document kinds", () => {
    expect(defs.sharedTexts.find((s) => s.key === "nation")).toEqual({
      key: "nation",
      sv: "Gästrike-Hälsinge nation",
      en: "Gästrike-Hälsinge nation",
      note: "Nationens namn i löptext",
    });
    expect(defs.scholarships).toHaveLength(21);
    // an empty English name stays empty: the scholarship is left off the English forms
    expect(defs.scholarships.find((s) => s.key === "blombergsson")?.en).toBe("");
    expect(defs.documentKinds.map((k) => k.key)).toEqual([
      "ladok_intyg",
      "personbevis",
      "gymnasiebetyg",
    ]);
  });

  it("survives a trip through blanketter.json", () => {
    expect(parseDefinitionsFile(serializeDefinitions(defs))).toEqual(defs);
  });

  it("leaves out comment rows and rows without a type, and keeps forms that are left out of the build", () => {
    const sheets = workbook([
      { typ: "# kommentar", nyckel: "x" },
      { svenska: "bara en anteckning" },
      { typ: "rubrik", svenska: "Rubrik" },
      { typ: "mellanrum", rader: "12,5" },
    ]);
    sheets[0].rows[0].push("med");
    sheets[0].rows[1].push("nej");
    const converted = convertWorkbook(sheets);
    expect(converted.forms[0].included).toBe(false);
    expect(converted.forms[0].rows).toEqual([
      { type: "heading", text: { sv: "Rubrik", en: "" } },
      { type: "space", height: 12.5 },
    ]);
  });

  it("names the sheet and row of a cell it cannot convert", () => {
    expect(errorOf(workbook([{ typ: "rubrik" }, { typ: "feild", nyckel: "x" }]))).toBe("test row 3: unknown type 'feild'");
    const field = { typ: "fält", nyckel: "x", svenska: "X" };
    expect(errorOf(workbook([{ ...field, bredd: "bred" }]))).toContain("test row 2");
    const choice = { typ: "val", nyckel: "v", val_svenska: "A;B" };
    expect(errorOf(workbook([{ ...choice, delnycklar: "a" }]))).toContain("test row 2");
    expect(errorOf(workbook([{ ...choice, delnycklar: "a;b", val_english: "X" }]))).toContain("test row 2");
  });
});
