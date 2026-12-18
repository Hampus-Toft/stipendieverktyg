/**
 * # Definitions file - Kernel logic (form building)
 *
 * **What it does:** turns the text of `blanketter.json` into
 * {@link FormDefinitions} and back (ADR 0015).
 *
 * **Why it exists:** the file is written by the form designer but can be
 * opened in any text editor, copied between projects or kept in git. Reading
 * it therefore *parses* it: anything that does not fit the model (a missing
 * property, a number written as text, a misspelled property name) is rejected
 * with a message that says where, instead of turning into a broken form later.
 * Writing it always gives the same text for the same definitions, with
 * properties in a fixed order, so a change shows up as a small diff.
 *
 * JSON needs no library, so there is no port: the use cases read and write the
 * file through `FileSystem` and call these functions.
 *
 * Checks that need more than one value, such as two rows with the same field
 * name, are not made here but in `validate.ts`.
 *
 * **What you will find here:** {@link parseDefinitionsFile} and
 * {@link serializeDefinitions}.
 *
 * @packageDocumentation
 */
import type { DocumentKind } from "../model/template";
import {
  ROW_TYPES,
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
import { DEFINITIONS_FILE } from "../project/projectFiles";
import { msg, type Message } from "../i18n/messages";

/** A JSON object, as read from the file. */
type JsonObject = Record<string, unknown>;

/** Where a value is in the file, e.g. `forms/ansokan/rows/6/type` (rows counted from 1). */
type Path = string;

/** Throws the error for a value that does not fit, naming where it is. */
function wrong(path: Path, problem: Message): never {
  throw new DefinitionError(msg("build-dialog-error-definitionsFileValue", { file: DEFINITIONS_FILE, path, problem }));
}

/** Reads the properties of one object, rejecting properties the model does not have. */
class ObjectReader {
  /**
   * @param value - The value that should be an object.
   * @param path - Where it is.
   * @param allowed - Every property name the object may have.
   */
  constructor(value: unknown, private readonly path: Path, allowed: readonly string[]) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) wrong(path, msg("build-dialog-text-expectedObject"));
    this.object = value as JsonObject;
    for (const name of Object.keys(this.object)) {
      if (!allowed.includes(name)) wrong(this.at(name), msg("build-dialog-text-unknownProperty"));
    }
  }

  private readonly object: JsonObject;

  /** The path of one property. */
  at(name: string): Path {
    return this.path ? `${this.path}/${name}` : name;
  }

  /** Whether the property is present. */
  has(name: string): boolean {
    return this.object[name] !== undefined;
  }

  /** The raw value of a property, which must be present. */
  value(name: string): unknown {
    if (!this.has(name)) wrong(this.at(name), msg("build-dialog-text-missing"));
    return this.object[name];
  }

  /** A text property; `fallback` when absent, or an error if there is none. */
  text(name: string, fallback?: string): string {
    if (!this.has(name) && fallback !== undefined) return fallback;
    const v = this.value(name);
    if (typeof v !== "string") wrong(this.at(name), msg("build-dialog-text-expectedText"));
    return v;
  }

  /** A number property; `undefined` when absent and optional. */
  number(name: string, optional: true): number | undefined;
  number(name: string): number;
  number(name: string, optional = false): number | undefined {
    if (!this.has(name) && optional) return undefined;
    const v = this.value(name);
    if (typeof v !== "number" || !Number.isFinite(v)) wrong(this.at(name), msg("build-dialog-text-expectedNumber"));
    return v;
  }

  /** A whole number of 0 or more; `undefined` when absent and optional. */
  count(name: string, optional: true): number | undefined;
  count(name: string): number;
  count(name: string, optional = false): number | undefined {
    const v = optional ? this.number(name, true) : this.number(name);
    if (v !== undefined && (!Number.isInteger(v) || v < 0)) wrong(this.at(name), msg("build-dialog-text-expectedWholeNumber"));
    return v;
  }

  /** A `true`/`false` property; `fallback` when absent. */
  yesNo(name: string, fallback: boolean): boolean {
    if (!this.has(name)) return fallback;
    const v = this.object[name];
    if (typeof v !== "boolean") wrong(this.at(name), msg("build-dialog-text-expectedYesNo"));
    return v;
  }

  /** A list property, each item read by `item`; `fallback` when absent. */
  list<T>(name: string, item: (value: unknown, path: Path, index: number) => T, fallback?: T[]): T[] {
    if (!this.has(name) && fallback !== undefined) return fallback;
    const v = this.value(name);
    if (!Array.isArray(v)) wrong(this.at(name), msg("build-dialog-text-expectedList"));
    return v.map((x, i) => item(x, `${this.at(name)}/${i + 1}`, i));
  }

  /** A list of texts; empty when absent. */
  texts(name: string): string[] {
    return this.list(name, (v, p) => {
      if (typeof v !== "string") wrong(p, msg("build-dialog-text-expectedText"));
      return v;
    }, []);
  }

  /** A {@link LocalText} property; `undefined` when absent and optional. */
  local(name: string, optional: true): LocalText | undefined;
  local(name: string): LocalText;
  local(name: string, optional = false): LocalText | undefined {
    if (!this.has(name) && optional) return undefined;
    const r = new ObjectReader(this.value(name), this.at(name), ["sv", "en"]);
    return { sv: r.text("sv"), en: r.text("en", "") };
  }
}

/** Reads one choice of a row. */
function readChoice(value: unknown, path: Path): RowChoice {
  const r = new ObjectReader(value, path, ["key", "sv", "en"]);
  return { key: r.text("key", ""), sv: r.text("sv"), en: r.text("en", "") };
}

/** Reads one row of a form. */
function readRow(value: unknown, path: Path): FormRow {
  const r = new ObjectReader(value, path, [
    "type",
    "key",
    "text",
    "help",
    "choices",
    "width",
    "columnWidths",
    "lines",
    "columns",
    "height",
    "maxLength",
    "sameLine",
    "note",
  ]);
  const type = r.text("type");
  if (!(ROW_TYPES as readonly string[]).includes(type)) wrong(r.at("type"), msg("build-dialog-text-unknownRowType", { type }));
  const row: FormRow = { type: type as RowType };
  if (r.has("key")) row.key = r.text("key");
  row.text = r.local("text", true);
  row.help = r.local("help", true);
  if (r.has("choices")) row.choices = r.list("choices", readChoice);
  row.width = r.number("width", true);
  if (r.has("columnWidths")) {
    row.columnWidths = r.list("columnWidths", (v, p) => {
      if (typeof v !== "number" || !Number.isFinite(v)) wrong(p, msg("build-dialog-text-expectedNumber"));
      return v;
    });
  }
  row.lines = r.count("lines", true);
  row.columns = r.count("columns", true);
  row.height = r.number("height", true);
  row.maxLength = r.count("maxLength", true);
  if (r.yesNo("sameLine", false)) row.sameLine = true;
  if (r.has("note")) row.note = r.text("note");
  return compact(row);
}

/** Reads one form. */
function readForm(value: unknown, path: Path): FormDefinition {
  // name the form by its id in later paths, so a message says which form
  const id = typeof value === "object" && value && typeof (value as JsonObject).id === "string" ? (value as JsonObject).id as string : "";
  const formPath = id ? `forms/${id}` : path;
  const r = new ObjectReader(value, formPath, [
    "id",
    "included",
    "title",
    "fileName",
    "witnesses",
    "certifiers",
    "requires",
    "labelWidth",
    "rows",
    "header",
    "watermark",
    "titleAlign",
  ]);
  return {
    id: r.text("id"),
    included: r.yesNo("included", true),
    title: r.local("title"),
    fileName: r.local("fileName"),
    witnesses: r.count("witnesses", true) ?? 0,
    certifiers: r.count("certifiers", true) ?? 0,
    requires: r.texts("requires"),
    labelWidth: r.number("labelWidth", true) ?? 150,
    rows: r.list("rows", readRow, []),
    ...(r.has("header") ? { header: r.value("header") as FormDefinition["header"] } : {}),
    ...(r.has("watermark") ? { watermark: r.value("watermark") as FormDefinition["watermark"] } : {}),
    ...(r.has("titleAlign") ? { titleAlign: r.value("titleAlign") as FormDefinition["titleAlign"] } : {}),
  };
}

/** Reads one shared text. */
function readSharedText(value: unknown, path: Path): SharedText {
  const r = new ObjectReader(value, path, [
    "key",
    "sv",
    "en",
    "note",
  ]);
  const text: SharedText = { key: r.text("key"), sv: r.text("sv"), en: r.text("en", "") };
  if (r.has("note")) text.note = r.text("note");
  return text;
}

/** Reads one scholarship. */
function readScholarship(value: unknown, path: Path): Scholarship {
  const r = new ObjectReader(value, path, [
    "key",
    "sv",
    "en",
    "requires",
    "reminder",
  ]);
  return {
    key: r.text("key"),
    sv: r.text("sv"),
    en: r.text("en", ""),
    requires: r.texts("requires"),
    reminder: r.local("reminder", true) ?? { sv: "", en: "" },
  };
}

/** Reads one document kind. */
function readDocumentKind(value: unknown, path: Path): DocumentKind {
  const r = new ObjectReader(value, path, [
    "key",
    "sv",
    "en",
    "keywords",
    "pdf",
  ]);
  return {
    key: r.text("key"),
    sv: r.text("sv"),
    en: r.text("en", ""),
    keywords: r.texts("keywords"),
    pdf: r.yesNo("pdf", true),
  };
}

/**
 * Reads `blanketter.json`.
 * @param text - The file's text.
 * @returns The definitions. Optional properties that are absent stay absent
 *   (`undefined`); lists and counts that are absent become empty or 0.
 * @throws `DefinitionError` if the text is not JSON, was written for a newer
 *   format, or has a value that does not fit; the message names the place, e.g.
 *   `forms/ansokan/rows/6/type`.
 * @example
 * ```ts
 * const defs = parseDefinitionsFile(await fs.readTextFile(path));
 * defs.forms[0].rows[0].type; // "heading"
 * ```
 */
export function parseDefinitionsFile(text: string): FormDefinitions {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new DefinitionError(msg("build-dialog-error-definitionsFileNotJson", { file: DEFINITIONS_FILE, details: String((e as Error).message) }));
  }
  const r = new ObjectReader(json, "", [
    "schemaVersion",
    "forms",
    "sharedTexts",
    "scholarships",
    "documentKinds",
    "images",
  ]);
  const version = r.count("schemaVersion");
  if (version > SCHEMA_VERSION) throw new DefinitionError(msg("build-dialog-error-definitionsFileTooNew", { file: DEFINITIONS_FILE, version }));
  return {
    schemaVersion: SCHEMA_VERSION,
    forms: r.list("forms", readForm, []),
    sharedTexts: r.list("sharedTexts", readSharedText, []),
    scholarships: r.list("scholarships", readScholarship, []),
    documentKinds: r.list("documentKinds", readDocumentKind, []),
    ...(r.has("images") ? { images: r.value("images") as FormDefinitions["images"] } : {}),
  };
}

/** Removes properties that are `undefined`, so they are not written. */
function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

/** A row with its properties in the order {@link FormRow} lists them, absent ones left out. */
function orderedRow(row: FormRow): FormRow {
  return compact({
    type: row.type,
    key: row.key,
    text: row.text && { sv: row.text.sv, en: row.text.en },
    help: row.help && { sv: row.help.sv, en: row.help.en },
    choices: row.choices?.map((c) => ({ key: c.key, sv: c.sv, en: c.en })),
    width: row.width,
    columnWidths: row.columnWidths,
    lines: row.lines,
    columns: row.columns,
    height: row.height,
    maxLength: row.maxLength,
    sameLine: row.sameLine || undefined,
    note: row.note || undefined,
  });
}

/**
 * Writes definitions as the text of `blanketter.json`: indented by two spaces,
 * properties in a fixed order, absent optional properties left out, ending
 * with a line break.
 * @param defs - The definitions.
 * @returns The file's text; {@link parseDefinitionsFile} reads it back to equal definitions.
 */
export function serializeDefinitions(defs: FormDefinitions): string {
  const ordered = {
    schemaVersion: SCHEMA_VERSION,
    forms: defs.forms.map((f) => ({
      id: f.id,
      included: f.included,
      title: { sv: f.title.sv, en: f.title.en },
      fileName: { sv: f.fileName.sv, en: f.fileName.en },
      witnesses: f.witnesses,
      certifiers: f.certifiers,
      requires: f.requires,
      labelWidth: f.labelWidth,
      rows: f.rows.map(orderedRow),
    })),
    sharedTexts: defs.sharedTexts.map((t) => compact({
      key: t.key,
      sv: t.sv,
      en: t.en,
      note: t.note || undefined,
    })),
    scholarships: defs.scholarships.map((s) => ({
      key: s.key,
      sv: s.sv,
      en: s.en,
      requires: s.requires,
      reminder: { sv: s.reminder.sv, en: s.reminder.en },
    })),
    documentKinds: defs.documentKinds.map((k) => ({
      key: k.key,
      sv: k.sv,
      en: k.en,
      keywords: k.keywords,
      pdf: k.pdf,
    })),
  };
  return JSON.stringify(ordered, null, 2) + "\n";
}
