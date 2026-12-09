/**
 * # Validation — Kernel logic (form building)
 *
 * **What it does:** checks every row of a form's sheet before anything is built,
 * and lists every mistake with its sheet and row number (in Swedish, for the
 * person editing the workbook).
 *
 * **Why it exists:** the workbook is edited by hand. A typo should give a clear
 * message such as "ansokan rad 14: okänd typ 'fätl'", not a broken PDF or a
 * crash. It also guarantees that every field name is unique and usable as a
 * column name in Excel.
 *
 * **What you will find here:** the row-type lists ({@link FIELD_TYPES},
 * {@link ROW_TYPES}, {@link TYPES}) and {@link validateForm}.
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
import type { FormDef, Row } from "./definitions";
import { isNumberText, num, split } from "./texts";

/** Row types that create a text box. */
export const FIELD_TYPES = new Set(["fält", "siffror", "datum", "belopp"]);
/** Row types that create a field and can share a line with others (column `samma_rad`). */
export const ROW_TYPES = new Set([...FIELD_TYPES, "kryss", "val"]);
/** Every known row type. */
export const TYPES = new Set([
  ...ROW_TYPES, "rubrik", "text", "liten text", "fet text", "flerrad", "krysslista", "stipendielista",
  "kolumnrubriker", "tabell", "signatur", "vittnen", "mellanrum", "sidbrytning",
]);
/** Field names: lower-case a–z, digits and underscore only (they become Excel column names). */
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
export function validateForm(form: FormDef, stip: Row[]): string[] {
  const errs: string[] = [];
  const keys = new Set<string>();
  const fid = form.id;
  let hasWitnessRow = false;

  const add = (name: string, r: Row) => {
    if (keys.has(name)) errs.push(`${fid} rad ${r._rad}: nyckeln '${name}' används redan på blanketten`);
    keys.add(name);
  };

  for (const r of form.rows) {
    const typ = (r.typ ?? "").toLowerCase();
    r.typ = typ;
    const where = `${fid} rad ${r._rad}`;
    if (!typ || typ.startsWith("#")) continue;
    if (!TYPES.has(typ)) {
      errs.push(`${where}: okänd typ '${typ}'`);
      continue;
    }
    const key = r.nyckel ?? "";
    const needsKey = ROW_TYPES.has(typ) || ["flerrad", "krysslista", "tabell"].includes(typ);
    if (needsKey && !key) {
      errs.push(`${where}: typen '${typ}' behöver en nyckel`);
      continue;
    }
    if (key && !KEY_RE.test(key)) errs.push(`${where}: nyckeln '${key}' får bara innehålla a–z, 0–9 och _`);
    const subs = split(r.delnycklar);
    for (const s of subs) {
      if (!KEY_RE.test(s)) errs.push(`${where}: delnyckeln '${s}' får bara innehålla a–z, 0–9 och _`);
    }
    if (["val", "krysslista", "tabell"].includes(typ)) {
      const sv = split(r.val_svenska);
      const en = split(r.val_english);
      if (!sv.length) errs.push(`${where}: val_svenska saknas`);
      if (sv.length !== subs.length) errs.push(`${where}: ${sv.length} alternativ i val_svenska men ${subs.length} delnycklar`);
      if (en.length && en.length !== sv.length) {
        errs.push(`${where}: olika antal alternativ på svenska (${sv.length}) och engelska (${en.length})`);
      }
    }
    if (typ === "siffror" && !r.max_tecken) errs.push(`${where}: siffror behöver max_tecken (antal rutor)`);
    if (typ === "tabell") {
      const b = split(r.bredd);
      if (b.length && b.length !== subs.length) errs.push(`${where}: ${b.length} bredder men ${subs.length} kolumner`);
    }
    for (const col of ["bredd", "rader", "kolumner", "max_tecken"]) {
      for (const part of split(r[col])) {
        if (!isNumberText(part)) errs.push(`${where}: kolumnen ${col} ska vara ett tal, inte '${part}'`);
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
  if (nW && !hasWitnessRow) errs.push(`${fid}: Blanketter anger ${nW} vittnen men fliken har ingen rad med typen vittnen`);
  if (hasWitnessRow && !nW) errs.push(`${fid}: fliken har en vittnen-rad men Blanketter anger 0 vittnen`);
  for (const s of stip) {
    if (!KEY_RE.test(s.nyckel)) errs.push(`Stipendier rad ${s._rad}: nyckeln '${s.nyckel}' får bara innehålla a–z, 0–9 och _`);
  }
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
