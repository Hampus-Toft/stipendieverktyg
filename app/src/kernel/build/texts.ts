/**
 * # Text helpers - Kernel logic (form building)
 *
 * **What it does:** small rules for reading cells of the definitions workbook:
 * lists separated by `;`, numbers written with a comma or a point, `{key}`
 * placeholders, safe file names, and finding e-mail addresses and web
 * addresses in a text (they become links in the form).
 *
 * **Why it exists:** the same rules are needed by the validator and the layout
 * engine. Keeping them in one place guarantees both read the workbook the same way.
 *
 * **What you will find here:** {@link split}, {@link num},
 * {@link isNumberText}, {@link fillText}, {@link safeFileName} and {@link findLinks}.
 *
 * @packageDocumentation
 */
import { msg, type Message, type ParamValue } from "../i18n/messages";
import { DefinitionError } from "../model/errors";
import type { TextLink } from "../model/layout";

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
export function num(s: string | undefined, def: number | undefined = undefined, where: ParamValue = ""): number {
  if (!s) {
    if (def === undefined) throw new DefinitionError(msg("build-dialog-error-numberMissing", { where }));
    return def;
  }
  const t = s.replace(",", ".").trim();
  const v = Number(t);
  if (t === "" || !Number.isFinite(v)) throw new DefinitionError(msg("build-dialog-error-notANumber", { where, value: s }));
  return v;
}

/**
 * Where something is in the definitions workbook, for messages: "ansokan row 14".
 * @param sheet - The sheet's name (a form's sheet is named by its id).
 * @param row - The Excel row number.
 */
export function rowRef(sheet: string, row: string | number): Message {
  return msg("build-dialog-text-sheetRow", { sheet, row });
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
 * fillText("Signed by {role}", { role: "the applicant" }); // "Signed by the applicant"
 * ```
 */
export function fillText(text: string, shared: Record<string, string>, extra: Record<string, string> = {}, where: ParamValue = ""): string {
  const values: Record<string, string> = { ...shared, ...extra };
  let current = text;
  for (let i = 0; i < 5; i++) {
    const next = current.replace(PLACEHOLDER, (_m, k: string) => {
      if (!(k in values)) {
        throw new DefinitionError(msg("build-dialog-error-unknownPlaceholder", { where, name: k }));
      }
      return values[k];
    });
    if (next === current) break;
    current = next;
  }
  return current;
}

/**
 * Makes a file name that works on every computer and website: Swedish å, ä
 * and ö become a, a and o, and other unusual characters are removed.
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

/** An e-mail address, or a web address starting with `http://`, `https://` or `www.`. */
const LINK_PATTERN = /(?<web>(?:https?:\/\/|www\.)[^\s<>"]+)|(?<mail>[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+)/gu;

/** Punctuation that ends a sentence rather than an address, such as the full stop in "Write to a@b.se." */
const TRAILING_PUNCTUATION = /[.,;:!?)]+$/;

/**
 * Finds the e-mail addresses and web addresses in a text, so the form can make
 * them links a reader can tab to.
 * @param text - One line of printed text.
 * @returns The links in order, each with where it starts and ends and where it goes.
 * @example
 * ```ts
 * findLinks("Mail stipendier@ghnation.se.");
 * // [{ start: 5, end: 27, target: "mailto:stipendier@ghnation.se" }]
 * findLinks("See www.ghnation.se");
 * // [{ start: 4, end: 19, target: "https://www.ghnation.se" }]
 * ```
 */
export function findLinks(text: string): TextLink[] {
  const links: TextLink[] = [];
  for (const match of text.matchAll(LINK_PATTERN)) {
    const found = match[0].replace(TRAILING_PUNCTUATION, "");
    const start = match.index;
    const end = start + found.length;
    if (match.groups?.mail) links.push({ start, end, target: `mailto:${found}` });
    else links.push({ start, end, target: found.startsWith("www.") ? `https://${found}` : found });
  }
  return links;
}
