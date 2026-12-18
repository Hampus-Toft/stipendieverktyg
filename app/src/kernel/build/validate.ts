/**
 * # Validation - Kernel logic (form building)
 *
 * **What it does:** checks the form definitions before anything is built, and
 * lists every mistake with the place it is in.
 *
 * **Why it exists:** the definitions are edited by people. A mistake should
 * give a clear message such as "ansokan row 14: the key 'namn' is already used
 * on the form", not a broken PDF or a crash. It also guarantees that every
 * field name is unique and usable as a column name in the review workbook.
 *
 * Reading the definitions already guarantees their shape: every row has a
 * known type and numbers are numbers (`definitionsFile.ts`,
 * `convertWorkbook.ts`). The checks here are the ones that look at what the
 * values mean, or at several rows at once.
 *
 * **Problems know where they are:** each {@link DefinitionProblem} says which
 * form and row (or scholarship) it belongs to and which property is wrong, so
 * the form designer can show it on that row. Its message also names the place
 * in words, so the build's error list and the command line can print it as is.
 *
 * **What you will find here:** {@link DefinitionProblem}, {@link ProblemPlace},
 * {@link validateDefinitions}, {@link validateForm}, {@link validateScholarships},
 * {@link validateListKeys} and {@link validateRequirements}.
 *
 * @packageDocumentation
 */
import {
  LINE_ROW_TYPES,
  type FormDefinition,
  type FormDefinitions,
  type FormRow,
  type RowType,
  type Scholarship,
} from "../model/formDefinition";
import { DOC_TYPES } from "../import/classify";
import { msg, type Message, type ParamValue } from "../i18n/messages";
import { rowRef } from "./texts";

/** What a problem is in. Positions count from 0, as in the lists of the model. */
export type ProblemPlace =
  | { kind: "form"; formId: string }
  | { kind: "row"; formId: string; row: number }
  | { kind: "scholarship"; index: number }
  | { kind: "sharedText"; index: number }
  | { kind: "documentKind"; index: number };

/** One mistake in the definitions. */
export interface DefinitionProblem {
  /** What it is in. */
  place: ProblemPlace;
  /** The property that is wrong, e.g. `"key"` or `"maxLength"`, when it is one property. */
  property?: string;
  /** What is wrong, naming the place in words, e.g. "ansokan row 14: ...". */
  message: Message;
}

/** Field names: lower-case a-z, digits and underscore only (they become Excel column names). */
const KEY_RE = /^[a-z0-9_]+$/;

/** Row types that make a field named by the row's key, or several named after it. */
const NEEDS_KEY = new Set<RowType>([
  ...LINE_ROW_TYPES,
  "multiline",
  "checklist",
  "table",
]);

/** Row types whose choices are required and whose choice keys become part of field names. */
const NEEDS_CHOICES = new Set<RowType>(["choice", "checklist", "table"]);

/** Where a row is, for messages: its workbook row while converting, otherwise its position counted from 1. */
function placeOf(form: FormDefinition, row: FormRow, index: number): ParamValue {
  return row.source ?? rowRef(form.id, index + 1);
}

/** Where a scholarship is, for messages. */
function scholarshipPlace(s: Scholarship, index: number): ParamValue {
  return s.source ?? rowRef("Stipendier", index + 1);
}

/**
 * Checks everything that is built: every included form, the scholarships and the requirements.
 * @param defs - The definitions.
 * @returns Every problem found, forms first in their order; an empty list means all is well.
 */
export function validateDefinitions(defs: FormDefinitions): DefinitionProblem[] {
  return [
    ...defs.forms.filter((f) => f.included).flatMap((f) => validateForm(f, defs.scholarships)),
    ...validateScholarships(defs.scholarships),
    ...validateListKeys("sharedText", defs.sharedTexts),
    ...validateListKeys("documentKind", defs.documentKinds),
    ...validateRequirements(defs),
  ];
}

/**
 * Checks one form's rows.
 * @param form - The form to check.
 * @param scholarships - The scholarships (their tick boxes are fields on a `scholarshipList` row, so their names must be unique too).
 * @returns Every problem found, each tied to its row (or, for a missing witnesses row, to the form).
 */
export function validateForm(form: FormDefinition, scholarships: Scholarship[]): DefinitionProblem[] {
  const errs: DefinitionProblem[] = [];
  const keys = new Set<string>();
  let witnessRow = -1;

  form.rows.forEach((row, index) => {
    const where = placeOf(form, row, index);
    const place: ProblemPlace = { kind: "row", formId: form.id, row: index };
    const problem = (property: string | undefined, message: Message) => errs.push(property ? { place, property, message } : { place, message });
    const add = (name: string) => {
      if (keys.has(name)) problem("key", msg("build-dialog-error-keyUsedTwice", { where, key: name }));
      keys.add(name);
    };
    const key = row.key ?? "";
    if (NEEDS_KEY.has(row.type) && !key) {
      problem("key", msg("build-dialog-error-typeNeedsKey", { where, type: row.type }));
      return;
    }
    if (key && !KEY_RE.test(key)) problem("key", msg("build-dialog-error-invalidKey", { where, key }));
    const choices = row.choices ?? [];
    if (NEEDS_CHOICES.has(row.type)) {
      if (!choices.length) problem("choices", msg("build-dialog-error-choicesMissing", { where }));
      for (const c of choices) {
        if (!KEY_RE.test(c.key)) problem("choices", msg("build-dialog-error-invalidSubKey", { where, key: c.key }));
      }
    }
    if (row.type === "digits" && !row.maxLength) problem("maxLength", msg("build-dialog-error-digitsNeedMaxChars", { where }));
    const widths = row.columnWidths ?? [];
    if (row.type === "table" && widths.length && widths.length !== choices.length) {
      problem("columnWidths", msg("build-dialog-error-widthsColumnsMismatch", { where, widths: widths.length, columns: choices.length }));
    }
    // field names this row will create
    if (LINE_ROW_TYPES.has(row.type) || row.type === "multiline") add(key);
    else if (row.type === "checklist") choices.forEach((c) => add(`${key}_${c.key}`));
    else if (row.type === "scholarshipList") scholarships.forEach((s) => add(`stip_${s.key}`));
    else if (row.type === "table") {
      for (let i = 1; i <= (row.lines ?? 3); i++) choices.forEach((c) => add(`${key}_${i}_${c.key}`));
    } else if (row.type === "witnesses") witnessRow = index;
  });
  if (form.witnesses && witnessRow < 0) {
    errs.push({
      place: { kind: "form", formId: form.id },
      property: "witnesses",
      message: msg("build-dialog-error-witnessRowMissing", { form: form.id, count: form.witnesses }),
    });
  }
  if (witnessRow >= 0 && !form.witnesses) {
    errs.push({
      place: { kind: "row", formId: form.id, row: witnessRow },
      message: msg("build-dialog-error-witnessCountZero", { form: form.id }),
    });
  }
  return errs;
}

/**
 * Checks the scholarships' keys, which become parts of field names (`stip_<key>`).
 * @param scholarships - The scholarships.
 * @returns One problem per key that is not lower-case a-z, digits and `_`.
 */
export function validateScholarships(scholarships: Scholarship[]): DefinitionProblem[] {
  return keyProblems(scholarships, (index) => ({ kind: "scholarship", index }), (index) => scholarshipPlace(scholarships[index], index));
}

/** The sheet each list was read from, for messages until the workbook is gone (#150). */
const LIST_SHEETS = {
  sharedText: "Gemensamt",
  documentKind: "Dokumenttyper",
} as const;

/**
 * Checks the keys of the shared texts or the document kinds: forms name them
 * as `{key}` and in `requires`, so each must be well formed and used once.
 * @param kind - Which list it is.
 * @param items - The list.
 * @returns One problem per key that is not lower-case a-z, digits and `_`, or is used twice.
 */
export function validateListKeys(kind: keyof typeof LIST_SHEETS, items: readonly { key: string }[]): DefinitionProblem[] {
  return keyProblems(items, (index) => ({ kind, index }), (index) => rowRef(LIST_SHEETS[kind], index + 1));
}

/**
 * The key problems of a list: malformed keys and keys used twice.
 * @param items - The list.
 * @param place - Where item `index` is.
 * @param where - Item `index`'s place in words.
 */
function keyProblems(
  items: readonly { key: string }[],
  place: (index: number) => ProblemPlace,
  where: (index: number) => ParamValue,
): DefinitionProblem[] {
  const seen = new Set<string>();
  return items.flatMap((item, index) => {
    const message = !KEY_RE.test(item.key)
      ? msg("build-dialog-error-invalidKey", { where: where(index), key: item.key })
      : seen.has(item.key) ? msg("build-dialog-error-keyUsedTwiceInList", { where: where(index), key: item.key }) : null;
    seen.add(item.key);
    return message ? [{ place: place(index), property: "key", message }] : [];
  });
}

/**
 * Checks that every requirement of a form or a scholarship names something an
 * applicant can send: a document kind, or one of the forms being built. A typo
 * must stop the build, or the requirement would silently be lost (ADR 0012, rule 4).
 *
 * @param defs - The definitions.
 * @returns One problem per unknown name, tied to the form or scholarship; empty when all is well.
 * @remarks Without document kinds the importer uses the kinds in code
 *   (`DOC_TYPES`), so those are the known kinds then. Forms left out of the
 *   build do not count.
 */
export function validateRequirements(defs: FormDefinitions): DefinitionProblem[] {
  const forms = defs.forms.filter((f) => f.included);
  const kinds = defs.documentKinds.length ? defs.documentKinds.map((k) => k.key) : DOC_TYPES.map(([key]) => key);
  const known = new Set([...kinds, ...forms.map((f) => f.id)]);
  const errs: DefinitionProblem[] = [];
  const check = (place: ProblemPlace, where: ParamValue, requires: string[]) => {
    for (const kind of requires) {
      if (!known.has(kind)) errs.push({ place, property: "requires", message: msg("build-dialog-error-unknownDocumentKind", { where, kind }) });
    }
  };
  forms.forEach((f, index) => check({ kind: "form", formId: f.id }, f.source ?? rowRef("Blanketter", index + 1), f.requires));
  defs.scholarships.forEach((s, index) => check({ kind: "scholarship", index }, scholarshipPlace(s, index), s.requires));
  return errs;
}
