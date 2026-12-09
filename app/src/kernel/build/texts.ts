/**
 * # Text helpers — Kernel logic (form building)
 *
 * **What it does:** small rules for reading cells of the definitions workbook:
 * lists separated by `;`, numbers written with a comma or a point, `{key}`
 * placeholders, and safe file names.
 *
 * **Why it exists:** the same rules are needed by the validator and the layout
 * engine. Keeping them in one place guarantees both read the workbook the same way.
 *
 * **What you will find here:** {@link split}, {@link num},
 * {@link isNumberText}, {@link fillText} and {@link safeFileName}.
 *
 * @packageDocumentation
 */
import { DefinitionError } from "../model/errors";

/**
 * Splits a `;`-separated cell into trimmed parts.
 * @example
 * ```ts
 * split(" HT; VT ");  // ["HT", "VT"]
 * split("");          // []
 * ```
 */
export function split(s: string | undefined): string[] {
  const v = s ?? "";
  return v.trim() ? v.split(";").map((p) => p.trim()) : [];
}

/**
 * Reads a number that may be written with a decimal comma (`"2,5"`) or point.
 * @param s - The cell text.
 * @param def - Value to use when the cell is empty. Without it an empty cell is an error.
 * @param where - Sheet and row, for the error message.
 * @throws `DefinitionError` if the text is not a number.
 */
export function num(s: string | undefined, def: number | undefined = undefined, where = ""): number {
  if (!s) {
    if (def === undefined) throw new DefinitionError(`${where}: tal saknas`);
    return def;
  }
  const t = s.replace(",", ".").trim();
  const v = Number(t);
  if (t === "" || !Number.isFinite(v)) throw new DefinitionError(`${where}: '${s}' är inte ett tal`);
  return v;
}

/** `true` if {@link num} would accept the text. */
export function isNumberText(s: string): boolean {
  const t = s.replace(",", ".").trim();
  return t !== "" && Number.isFinite(Number(t));
}

const PLACEHOLDER = /\{([a-z0-9_]+)\}/g;

/**
 * Replaces `{key}` placeholders with shared texts from the "Gemensamt" sheet.
 *
 * @remarks
 * Shared texts may themselves contain placeholders; up to five rounds of
 * replacement are made.
 * @param text - Text with placeholders.
 * @param shared - Shared texts in the current language.
 * @param extra - Additional values for this text only, e.g. `{ n: "2" }` for "Witness {n}".
 * @param where - Sheet and row, for the error message.
 * @throws `DefinitionError` for a placeholder that has no text.
 * @example
 * ```ts
 * fillText("Signeras av {roll}", { roll: "sökanden" }); // "Signeras av sökanden"
 * ```
 */
export function fillText(text: string, shared: Record<string, string>, extra: Record<string, string> = {}, where = ""): string {
  const values: Record<string, string> = { ...shared, ...extra };
  let current = text;
  for (let i = 0; i < 5; i++) {
    const next = current.replace(PLACEHOLDER, (_m, k: string) => {
      if (!(k in values)) {
        throw new DefinitionError(`${where}: okänd platshållare {${k}} (finns inte på fliken Gemensamt)`);
      }
      return values[k];
    });
    if (next === current) break;
    current = next;
  }
  return current;
}

/**
 * Makes a file name that works on every computer and website: å/ä/ö become a/a/o
 * and other unusual characters are removed.
 * @returns The safe name, or `"blankett"` if nothing is left.
 * @example
 * ```ts
 * safeFileName("GH-Ansökan Göransson"); // "GH-Ansokan Goransson"
 * ```
 */
export function safeFileName(name: string): string {
  const mapped = name
    .replace(/[åä]/g, "a").replace(/ö/g, "o")
    .replace(/[ÅÄ]/g, "A").replace(/Ö/g, "O");
  return mapped.replace(/[^A-Za-z0-9 ._-]/g, "").trim() || "blankett";
}
