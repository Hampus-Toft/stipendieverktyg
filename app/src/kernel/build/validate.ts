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
 * **What you will find here:** {@link validateForm} and {@link validateRequirements}.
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
 * Checks one form's rows.
 * @param form - The form to check.
 * @param scholarships - The scholarships (their tick boxes are fields on a `scholarshipList` row, so their names must be unique too).
 * @returns Every problem found, as messages for the user; an empty list means all is well.
 */
export function validateForm(form: FormDefinition, scholarships: Scholarship[]): Message[] {
  const errs: Message[] = [];
  const keys = new Set<string>();
  let hasWitnessRow = false;

  form.rows.forEach((row, index) => {
    const where = placeOf(form, row, index);
    const add = (name: string) => {
      if (keys.has(name)) errs.push(msg("build-dialog-error-keyUsedTwice", { where, key: name }));
      keys.add(name);
    };
    const key = row.key ?? "";
    if (NEEDS_KEY.has(row.type) && !key) {
      errs.push(msg("build-dialog-error-typeNeedsKey", { where, type: row.type }));
      return;
    }
    if (key && !KEY_RE.test(key)) errs.push(msg("build-dialog-error-invalidKey", { where, key }));
    const choices = row.choices ?? [];
    if (NEEDS_CHOICES.has(row.type)) {
      if (!choices.length) errs.push(msg("build-dialog-error-choicesMissing", { where }));
      for (const c of choices) {
        if (!KEY_RE.test(c.key)) errs.push(msg("build-dialog-error-invalidSubKey", { where, key: c.key }));
      }
    }
    if (row.type === "digits" && !row.maxLength) errs.push(msg("build-dialog-error-digitsNeedMaxChars", { where }));
    const widths = row.columnWidths ?? [];
    if (row.type === "table" && widths.length && widths.length !== choices.length) {
      errs.push(msg("build-dialog-error-widthsColumnsMismatch", { where, widths: widths.length, columns: choices.length }));
    }
    // field names this row will create
    if (LINE_ROW_TYPES.has(row.type) || row.type === "multiline") add(key);
    else if (row.type === "checklist") choices.forEach((c) => add(`${key}_${c.key}`));
    else if (row.type === "scholarshipList") scholarships.forEach((s) => add(`stip_${s.key}`));
    else if (row.type === "table") {
      for (let i = 1; i <= (row.lines ?? 3); i++) choices.forEach((c) => add(`${key}_${i}_${c.key}`));
    } else if (row.type === "witnesses") hasWitnessRow = true;
  });
  if (form.witnesses && !hasWitnessRow) errs.push(msg("build-dialog-error-witnessRowMissing", { form: form.id, count: form.witnesses }));
  if (hasWitnessRow && !form.witnesses) errs.push(msg("build-dialog-error-witnessCountZero", { form: form.id }));
  scholarships.forEach((s, index) => {
    if (!KEY_RE.test(s.key)) errs.push(msg("build-dialog-error-invalidKey", { where: scholarshipPlace(s, index), key: s.key }));
  });
  return errs;
}

/**
 * Checks that every requirement of a form or a scholarship names something an
 * applicant can send: a document kind, or one of the forms being built. A typo
 * must stop the build, or the requirement would silently be lost (ADR 0012, rule 4).
 *
 * @param defs - The definitions.
 * @returns One message per unknown name, naming the form or scholarship; empty when all is well.
 * @remarks Without document kinds the importer uses the kinds in code
 *   (`DOC_TYPES`), so those are the known kinds then. Forms left out of the
 *   build do not count.
 */
export function validateRequirements(defs: FormDefinitions): Message[] {
  const forms = defs.forms.filter((f) => f.included);
  const kinds = defs.documentKinds.length ? defs.documentKinds.map((k) => k.key) : DOC_TYPES.map(([key]) => key);
  const known = new Set([...kinds, ...forms.map((f) => f.id)]);
  const errs: Message[] = [];
  const check = (where: ParamValue, requires: string[]) => {
    for (const kind of requires) {
      if (!known.has(kind)) errs.push(msg("build-dialog-error-unknownDocumentKind", { where, kind }));
    }
  };
  forms.forEach((f, index) => check(f.source ?? rowRef("Blanketter", index + 1), f.requires));
  defs.scholarships.forEach((s, index) => check(scholarshipPlace(s, index), s.requires));
  return errs;
}
