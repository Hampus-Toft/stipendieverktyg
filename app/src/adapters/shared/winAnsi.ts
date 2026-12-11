/**
 * # WinAnsi character rules - Adapter helper (shared)
 *
 * **What it is:** which characters the built-in PDF fonts can draw. That is the
 * "WinAnsi" character set: Western European letters, including the Swedish a-ring, a-umlaut and o-umlaut, and e-acute.
 *
 * **Why it is shared:** the text measurer (`standard-fonts`) and the PDF drawer
 * (`pdf-lib`) must replace unsupported characters the same way, or measured and
 * drawn widths would differ. Keeping the rule in one place guarantees that.
 *
 * **What you will find here:** {@link canDrawWithStandardFonts} and {@link toWinAnsi}.
 *
 * @packageDocumentation
 */
import { Encodings } from "@pdf-lib/standard-fonts";

/** `true` if the built-in PDF fonts have this character. */
export function canDrawWithStandardFonts(ch: string): boolean {
  return Encodings.WinAnsi.canEncodeUnicodeCodePoint(ch.codePointAt(0)!);
}

/**
 * Replaces every character the built-in fonts cannot draw with `?`.
 * @example
 * ```ts
 * toWinAnsi("G\u00f6ran \u2265 3"); // "G\u00f6ran ? 3": the o-umlaut is kept, the "greater than or equal" sign is not
 * ```
 */
export function toWinAnsi(text: string): string {
  let out = "";
  for (const ch of text) out += canDrawWithStandardFonts(ch) ? ch : "?";
  return out;
}
