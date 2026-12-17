/**
 * # Row edits - Kernel logic (form designer)
 *
 * **What it does:** the changes the form designer makes to a form's list of
 * rows: add a row, duplicate one, remove one, and move one to another place.
 * It also suggests a field name from a label, such as `fodelsedatum` from
 * "Födelsedatum", that no other row of the form uses.
 *
 * **Why it exists:** these rules (where a new row goes, what a copy is
 * called, which properties a new row starts with) are the same whatever the
 * window looks like, so they live in the kernel and are tested without one.
 * Every function changes the form it is given and says which row to choose next.
 *
 * **What you will find here:** {@link addRow}, {@link duplicateRow},
 * {@link removeRow}, {@link moveRow}, {@link suggestKey} and {@link takenKeys}.
 *
 * @packageDocumentation
 */
import {
  ROW_PROPERTIES,
  type FormDefinition,
  type FormRow,
  type RowType,
} from "../model/formDefinition";

/** The longest field name {@link suggestKey} suggests. */
const MAX_KEY_LENGTH = 30;

/**
 * The field names the rows of a form use.
 * @param form - The form.
 * @param except - A row to leave out, e.g. the one being renamed.
 * @returns Every `key` of the form's rows.
 */
export function takenKeys(form: FormDefinition, except?: FormRow): Set<string> {
  return new Set(form.rows.filter((r) => r !== except && r.key).map((r) => r.key!));
}

/**
 * Suggests a field name from a label: lower-case `a-z`, digits and `_`, with
 * å, ä and ö written as a, a and o, and a number added if the name is taken.
 * @param text - The label, or an existing field name to copy.
 * @param taken - Names already in use.
 * @returns A free field name; `"falt"` (and `falt_2` …) when the label has no letters.
 * @example suggestKey("Födelsedatum", new Set()) // "fodelsedatum"
 * @example suggestKey("namn", new Set(["namn"])) // "namn_2"
 */
export function suggestKey(text: string, taken: ReadonlySet<string>): string {
  const base = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, MAX_KEY_LENGTH)
    .replace(/_+$/, "") || "falt";
  const stem = base.replace(/_\d+$/, "");
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${stem}_${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/**
 * Adds an empty row of a kind after a row (or first, in an empty form).
 * A row that makes fields gets a free field name, so the form stays valid
 * until the user writes a label.
 * @param form - The form; changed in place.
 * @param type - The kind of row.
 * @param after - The row to add it after; -1 adds it first.
 * @returns The new row's position.
 */
export function addRow(form: FormDefinition, type: RowType, after: number): number {
  const row: FormRow = { type };
  if (ROW_PROPERTIES[type].includes("key")) row.key = suggestKey("", takenKeys(form));
  if (ROW_PROPERTIES[type].includes("text")) row.text = { sv: "", en: "" };
  if (type === "digits") row.maxLength = 10;
  if (ROW_PROPERTIES[type].includes("choices")) row.choices = [{ key: "a", sv: "", en: "" }];
  const at = Math.min(Math.max(after + 1, 0), form.rows.length);
  form.rows.splice(at, 0, row);
  return at;
}

/**
 * Puts a copy of a row right after it. The copy gets a free field name.
 * @param form - The form; changed in place.
 * @param index - The row to copy.
 * @returns The copy's position.
 */
export function duplicateRow(form: FormDefinition, index: number): number {
  const original = form.rows[index];
  const copy: FormRow = JSON.parse(JSON.stringify(original));
  if (copy.key) copy.key = suggestKey(copy.key, takenKeys(form));
  delete copy.source;
  form.rows.splice(index + 1, 0, copy);
  return index + 1;
}

/**
 * Removes a row.
 * @param form - The form; changed in place.
 * @param index - The row to remove.
 * @returns The position to choose next: the row that took its place, or the new last row (-1 when none is left).
 */
export function removeRow(form: FormDefinition, index: number): number {
  form.rows.splice(index, 1);
  return Math.min(index, form.rows.length - 1);
}

/**
 * Moves a row to another position; the rows between shift by one.
 * @param form - The form; changed in place.
 * @param from - The row to move.
 * @param to - Its new position, counted in the list after the move (clamped to the list).
 * @returns The row's new position.
 */
export function moveRow(form: FormDefinition, from: number, to: number): number {
  const target = Math.min(Math.max(to, 0), form.rows.length - 1);
  const [row] = form.rows.splice(from, 1);
  form.rows.splice(target, 0, row);
  return target;
}
