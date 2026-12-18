/**
 * # Workbook conversion - Kernel logic (form building)
 *
 * **What it does:** turns the sheets of `blankettdefinitioner.xlsx` into the
 * typed {@link FormDefinitions} that `blanketter.json` holds (ADR 0015, rule 7).
 *
 * **Why it exists:** the nation's forms exist only as a workbook. They are
 * converted once, and then the workbook is no longer used. Until the switch,
 * the build also converts the workbook every time, so the converted
 * definitions are tested on every build. The conversion keeps the meaning of
 * every cell, so a converted form gets the same fields and version code:
 * - Swedish row types become English identifiers ({@link ROW_TYPE_NAMES})
 * - `;`-separated choices and their `delnycklar` become one list of `{ key, sv, en }`
 * - number cells become numbers, `samma_rad` becomes `true`, `kräver` a list
 * - comment rows (a `typ` starting with `#`) and rows without a type are left out
 * - each form, row and scholarship remembers its sheet and row in `source`, so
 *   messages still point into the workbook (not saved in `blanketter.json`)
 *
 * **What you will find here:** {@link convertWorkbook} and {@link ROW_TYPE_NAMES}.
 *
 * @packageDocumentation
 */
import type { SheetData } from "../ports";
import {
  SCHEMA_VERSION,
  type FormDefinition,
  type FormDefinitions,
  type FormRow,
  type LocalText,
  type RowChoice,
  type RowType,
  type Scholarship,
  type SharedText,
} from "../model/formDefinition";
import { DefinitionError } from "../model/errors";
import { msg, type Message, type ParamValue } from "../i18n/messages";
import { DEFINITIONS_FILE } from "../project/projectFiles";
import {
  parseDefinitions,
  parseDocumentKinds,
  rowsOf,
  type Row,
} from "./definitions";
import { num, rowRef, split } from "./texts";

/** The workbook's row types (column `typ`) and the model's names for them. */
export const ROW_TYPE_NAMES: Readonly<Record<string, RowType>> = {
  "fält": "text",
  "siffror": "digits",
  "datum": "date",
  "belopp": "amount",
  "kryss": "checkbox",
  "val": "choice",
  "flerrad": "multiline",
  "krysslista": "checklist",
  "stipendielista": "scholarshipList",
  "tabell": "table",
  "kolumnrubriker": "columnHeadings",
  "rubrik": "heading",
  "text": "paragraph",
  "fet text": "boldText",
  "liten text": "smallText",
  "mellanrum": "space",
  "sidbrytning": "pageBreak",
  "signatur": "signature",
  "vittnen": "witnesses",
};

/** Row types whose `bredd` is one width per column instead of one field width. */
const COLUMN_TYPES = new Set<RowType>(["table", "columnHeadings"]);

/** A text in both languages from two cells; `undefined` when both are empty. */
function local(sv: string | undefined, en: string | undefined): LocalText | undefined {
  return sv || en ? { sv: sv ?? "", en: en ?? "" } : undefined;
}

/** A whole number from a cell, or `undefined` for an empty cell. */
function whole(cell: string | undefined, where: ParamValue): number | undefined {
  return cell ? Math.trunc(num(cell, undefined, where)) : undefined;
}

/**
 * The choices of a row: `delnycklar` paired with `val_svenska` and `val_english`.
 * `columnHeadings` have no keys, so every key is empty.
 * @throws `DefinitionError` when the lists have different lengths.
 */
function choicesOf(row: Row, type: RowType, where: ParamValue): RowChoice[] | undefined {
  const sv = split(row.val_svenska);
  const en = split(row.val_english);
  const keys = split(row.delnycklar);
  if (!sv.length && !keys.length) return undefined;
  if (type !== "columnHeadings" && sv.length !== keys.length) {
    throw new DefinitionError(msg("build-dialog-error-choicesSubKeysMismatch", { where, choices: sv.length, subKeys: keys.length }));
  }
  if (en.length && en.length !== sv.length) {
    throw new DefinitionError(msg("build-dialog-error-choicesLanguageMismatch", { where, sv: sv.length, en: en.length }));
  }
  return sv.map((text, i) => ({ key: keys[i] ?? "", sv: text, en: en[i] ?? "" }));
}

/**
 * Converts one row of a form's sheet.
 * @returns The row, or `undefined` for a comment row or a row without a type.
 */
function convertRow(row: Row, formId: string): FormRow | undefined {
  const typ = (row.typ ?? "").trim().toLowerCase();
  if (!typ || typ.startsWith("#")) return undefined;
  const where = rowRef(formId, row._rad);
  const type = ROW_TYPE_NAMES[typ];
  if (!type) throw new DefinitionError(msg("build-dialog-error-unknownType", { where, type: typ }));
  const out: FormRow = { type };
  if (row.nyckel) out.key = row.nyckel;
  out.text = local(row.svenska, row.english);
  out.help = local(row["hjälp_svenska"], row["hjälp_english"]);
  out.choices = choicesOf(row, type, where);
  if (row.bredd) {
    if (COLUMN_TYPES.has(type)) out.columnWidths = split(row.bredd).map((b) => num(b, undefined, where));
    else out.width = num(row.bredd, undefined, where);
  }
  if (type === "space") out.height = row.rader ? num(row.rader, undefined, where) : undefined;
  else out.lines = whole(row.rader, where);
  out.columns = whole(row.kolumner, where);
  out.maxLength = whole(row.max_tecken, where);
  if (row.samma_rad) out.sameLine = true;
  if (row.anteckning) out.note = row.anteckning;
  out.source = where;
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as FormRow;
}

/**
 * Runs `convert` on each item, collecting the problems instead of stopping at the first.
 * @param problems - Receives the message of every `DefinitionError` thrown.
 * @returns The converted items; an item that failed is left out.
 */
function each<T, U>(items: T[], problems: Message[], convert: (item: T) => U | undefined): U[] {
  const out: U[] = [];
  for (const item of items) {
    try {
      const converted = convert(item);
      if (converted !== undefined) out.push(converted);
    } catch (e) {
      if (!(e instanceof DefinitionError)) throw e;
      problems.push(e.text);
    }
  }
  return out;
}

/** Converts one row of the "Blanketter" sheet and the rows of the form's own sheet. */
function convertForm(meta: Row, sheet: SheetData | undefined, problems: Message[]): FormDefinition {
  const where = rowRef("Blanketter", meta._rad);
  const med = (meta.med ?? "ja").toLowerCase();
  return {
    id: meta.id,
    included: ![
      "nej",
      "no",
      "n",
      "0",
    ].includes(med),
    title: { sv: meta.titel_svenska ?? "", en: meta.titel_english ?? "" },
    fileName: { sv: meta.filnamn_svenska ?? "", en: meta.filnamn_english ?? "" },
    witnesses: Math.trunc(num(meta.vittnen, 0, where)),
    certifiers: Math.trunc(num(meta.intygare, 0, where)),
    requires: split(meta["kräver"]).filter((k) => k),
    labelWidth: num(meta.etikettbredd, 150, where),
    rows: sheet ? each(rowsOf(sheet), problems, (r) => convertRow(r, meta.id)) : [],
    source: where,
  };
}

/**
 * Converts a definitions workbook into the model of `blanketter.json`.
 * @param sheets - Every sheet of the workbook, from a `SpreadsheetReader`.
 * @returns The definitions, with every form (also those whose `med` column
 *   leaves them out, as `included: false`), shared text, scholarship and
 *   document kind, in sheet order.
 * @throws `DefinitionError` for a missing sheet; or one listing every
 *   unknown row type, number cell that is not a number, and pair of choice
 *   lists of different lengths, each with its sheet and row.
 */
export function convertWorkbook(sheets: SheetData[]): FormDefinitions {
  parseDefinitions(sheets); // the same checks for missing sheets as a build makes
  const byName = new Map(sheets.map((s) => [s.name, s]));
  const problems: Message[] = [];
  const forms = each(rowsOf(byName.get("Blanketter")!).filter((r) => r.id), problems, (r) => convertForm(r, byName.get(r.id), problems));
  const sharedTexts: SharedText[] = rowsOf(byName.get("Gemensamt")!)
    .filter((r) => r.nyckel)
    .map((r) => {
      const text: SharedText = { key: r.nyckel, sv: r.svenska ?? "", en: r.english ?? "" };
      if (r.anteckning) text.note = r.anteckning;
      return text;
    });
  const scholarships: Scholarship[] = rowsOf(byName.get("Stipendier")!)
    .filter((r) => r.nyckel)
    .map((r) => ({
      key: r.nyckel,
      sv: r.svenska ?? "",
      en: r.english ?? "",
      requires: split(r["kräver"]).filter((k) => k),
      reminder: { sv: r["påminnelse_svenska"] ?? "", en: r["påminnelse_english"] ?? "" },
      source: rowRef("Stipendier", r._rad),
    }));
  const kindSheet = byName.get("Dokumenttyper");
  if (problems.length) throw new DefinitionError(msg("build-dialog-error-definitionMistakes", { file: DEFINITIONS_FILE }), problems);
  return {
    schemaVersion: SCHEMA_VERSION,
    forms,
    sharedTexts,
    scholarships,
    documentKinds: kindSheet ? parseDocumentKinds(kindSheet) : [],
  };
}
