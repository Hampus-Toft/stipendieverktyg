/**
 * # Validation - Kernel logic (form building)
 *
 * **What it does:** checks every row of a form's sheet before anything is built,
 * and lists every mistake with its sheet and row number (in Swedish, for the
 * person editing the workbook).
 *
 * **Why it exists:** the workbook is edited by hand. A typo should give a clear
 * message such as "ansokan row 14: unknown type 'feild'", not a broken PDF or a
 * crash. It also guarantees that every field name is unique and usable as a
 * column name in Excel.
 *
 * **What you will find here:** the row-type lists ({@link FIELD_TYPES},
 * {@link ROW_TYPES}, {@link TYPES}), {@link validateForm} and
 * {@link validateRequirements}.
 *
 * **Row types** (column `typ`):
 * - fields on one row: `fält` (text), `siffror` (one digit per box), `datum`,
 *   `belopp` (amount in kr), `kryss` (tick box), `val` (choose one)
 * - blocks: `flerrad` (multi-line text), `krysslista` (list of tick boxes),
 *   `stipendielista` (tick box per scholarship), `tabell`, `kolumnrubriker`
 * - text and layout: `rubrik`, `text`, `fet text`, `liten text`, `mellanrum`, `sidbrytning`
 * - signing: `signatur`, `vittnen`
 * - a `typ` starting with `#` is a comment and is ignored
 *
 * @packageDocumentation
 */
import type { Definitions, FormDef, Row } from "./definitions";
import { DOC_TYPES } from "../import/classify";
import { msg, type Message } from "../i18n/messages";
import {
  isNumberText,
  num,
  rowRef,
  split,
} from "./texts";

/** Row types that create a text box. (The type names are the workbook's own words.) */
export const FIELD_TYPES = new Set([
  "fält",
  "siffror",
  "datum",
  "belopp",
]);
/** Row types that create a field and can share a line with others (column `samma_rad`). */
export const ROW_TYPES = new Set([...FIELD_TYPES, "kryss", "val"]);
/** Every known row type. */
export const TYPES = new Set([
  ...ROW_TYPES,
  "rubrik",
  "text",
  "liten text",
  "fet text",
  "flerrad",
  "krysslista",
  "stipendielista",
  "kolumnrubriker",
  "tabell",
  "signatur",
  "vittnen",
  "mellanrum",
  "sidbrytning",
]);
/** Field names: lower-case a-z, digits and underscore only (they become Excel column names). */
const KEY_RE = /^[a-z0-9_]+$/;

/**
 * Checks one form's rows.
 *
 * @remarks
 * Also writes each row's `typ` back in lower case; the layout engine relies on that.
 * @param form - The form to check.
 * @param stip - The scholarships (their field names must be unique too).
 * @returns Every problem found, as messages for the user; an empty list means all is well.
 */
export function validateForm(form: FormDef, stip: Row[]): Message[] {
  const errs: Message[] = [];
  const keys = new Set<string>();
  const fid = form.id;
  let hasWitnessRow = false;

  const add = (name: string, r: Row) => {
    if (keys.has(name)) errs.push(msg("build-dialog-error-keyUsedTwice", { where: rowRef(fid, r._rad), key: name }));
    keys.add(name);
  };

  for (const r of form.rows) {
    const typ = (r.typ ?? "").toLowerCase();
    r.typ = typ;
    const where = rowRef(fid, r._rad);
    if (!typ || typ.startsWith("#")) continue;
    if (!TYPES.has(typ)) {
      errs.push(msg("build-dialog-error-unknownType", { where, type: typ }));
      continue;
    }
    const key = r.nyckel ?? "";
    const needsKey = ROW_TYPES.has(typ) || ["flerrad", "krysslista", "tabell"].includes(typ);
    if (needsKey && !key) {
      errs.push(msg("build-dialog-error-typeNeedsKey", { where, type: typ }));
      continue;
    }
    if (key && !KEY_RE.test(key)) errs.push(msg("build-dialog-error-invalidKey", { where, key }));
    const subs = split(r.delnycklar);
    for (const s of subs) {
      if (!KEY_RE.test(s)) errs.push(msg("build-dialog-error-invalidSubKey", { where, key: s }));
    }
    if (["val", "krysslista", "tabell"].includes(typ)) {
      const sv = split(r.val_svenska);
      const en = split(r.val_english);
      if (!sv.length) errs.push(msg("build-dialog-error-choicesMissing", { where }));
      if (sv.length !== subs.length) errs.push(msg("build-dialog-error-choicesSubKeysMismatch", { where, choices: sv.length, subKeys: subs.length }));
      if (en.length && en.length !== sv.length) {
        errs.push(msg("build-dialog-error-choicesLanguageMismatch", { where, sv: sv.length, en: en.length }));
      }
    }
    if (typ === "siffror" && !r.max_tecken) errs.push(msg("build-dialog-error-digitsNeedMaxChars", { where }));
    if (typ === "tabell") {
      const b = split(r.bredd);
      if (b.length && b.length !== subs.length) errs.push(msg("build-dialog-error-widthsColumnsMismatch", { where, widths: b.length, columns: subs.length }));
    }
    for (const col of [
      "bredd",
      "rader",
      "kolumner",
      "max_tecken",
    ]) {
      for (const part of split(r[col])) {
        if (!isNumberText(part)) errs.push(msg("build-dialog-error-columnNotANumber", { where, column: col, value: part }));
      }
    }
    // field names this row will create
    if (ROW_TYPES.has(typ) || typ === "flerrad") add(key, r);
    else if (typ === "krysslista") subs.forEach((s) => add(`${key}_${s}`, r));
    else if (typ === "stipendielista") stip.forEach((s) => add(`stip_${s.nyckel}`, r));
    else if (typ === "tabell") {
      const n = safeInt(r.rader, 3);
      for (let i = 1; i <= n; i++) subs.forEach((s) => add(`${key}_${i}_${s}`, r));
    } else if (typ === "vittnen") hasWitnessRow = true;
  }
  const nW = safeInt(form.meta.vittnen, 0);
  if (nW && !hasWitnessRow) errs.push(msg("build-dialog-error-witnessRowMissing", { form: fid, count: nW }));
  if (hasWitnessRow && !nW) errs.push(msg("build-dialog-error-witnessCountZero", { form: fid }));
  for (const s of stip) {
    if (!KEY_RE.test(s.nyckel)) errs.push(msg("build-dialog-error-invalidKey", { where: rowRef("Stipendier", s._rad), key: s.nyckel }));
  }
  return errs;
}

/**
 * Checks that every `kräver` column (sheets "Blanketter" and "Stipendier") names something an applicant can send: a
 * kind on the "Dokumenttyper" sheet, or one of the forms being built. A typo
 * must stop the build, or the requirement would silently be lost (ADR 0012, rule 4).
 *
 * @param defs - The definitions.
 * @returns One message per unknown name, naming the sheet and row; empty when all is well.
 * @remarks Without a "Dokumenttyper" sheet the importer uses the kinds in code
 *   (`DOC_TYPES`), so those are the known kinds then.
 */
export function validateRequirements(defs: Definitions): Message[] {
  const known = new Set([...(defs.kinds?.map((k) => k.key) ?? DOC_TYPES.map(([key]) => key)), ...defs.forms.map((f) => f.id)]);
  const errs: Message[] = [];
  const check = (sheet: string, r: Row) => {
    for (const kind of split(r["kräver"])) {
      if (kind && !known.has(kind)) errs.push(msg("build-dialog-error-unknownDocumentKind", { where: rowRef(sheet, r._rad), kind }));
    }
  };
  defs.forms.forEach((f) => check("Blanketter", f.meta));
  defs.stip.forEach((s) => check("Stipendier", s));
  return errs;
}

/** A whole number from a cell, or `def` if the cell is empty or not a number (reported elsewhere). */
function safeInt(s: string | undefined, def: number): number {
  try {
    return Math.trunc(num(s, def));
  } catch {
    return def;
  }
}
