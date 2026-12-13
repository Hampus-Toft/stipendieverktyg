/**
 * # Version code - Kernel logic (form building)
 *
 * **What it does:** calculates the six-character version code of a form (e.g.
 * `848631`). It is printed in the footer and stored in the template index.
 *
 * **Why it exists:** the importer must know *exactly* where each field sat on the
 * version an applicant filled in. The code is a fingerprint of all field
 * positions: if any field moves, the code changes; if nothing moves, it stays
 * the same.
 *
 * **Why it looks the way it does:** it was written to give the same code as the
 * original Python tool. That compatibility was dropped (ADR 0006) and this file
 * can be simplified (#64). The Python tool fingerprinted Python's own text form of
 * the field list (`json.dumps`). That text writes a coordinate as `50` when
 * Python held it as a whole number, and as `50.0` when it held it as a
 * decimal. This file reproduces those rules exactly. The layout engine
 * therefore tracks, for the few coordinates where it matters, whether Python
 * would have had a whole number ({@link PyNum}).
 *
 * **What you will find here:** {@link PyNum} and its helpers, {@link pyRound2},
 * {@link pyDumps} and {@link geometryHash}.
 *
 * @packageDocumentation
 */
import type { Hasher } from "../ports";

/**
 * A number plus whether Python would have held it as a whole number (`int`)
 * rather than a decimal (`float`).
 */
export interface PyNum {
  /** The value. */
  v: number;
  /** `true` if Python would have held it as a whole number. */
  int: boolean;
}

/** A Python whole number. */
export const pyInt = (v: number): PyNum => ({ v, int: true });
/** A Python decimal number. */
export const pyFloat = (v: number): PyNum => ({ v, int: false });
/** Python addition: whole only if both parts are whole. */
export const pyAdd = (a: PyNum, b: PyNum): PyNum => ({ v: a.v + b.v, int: a.int && b.int });
/** Python `min(a, b)`: keeps `a` unless `b` is strictly smaller (so the "kind" of `a` survives a tie). */
export const pyMin = (a: PyNum, b: PyNum): PyNum => (b.v < a.v ? b : a);
/** Python `max(a, b)`: keeps `a` unless `b` is strictly larger. */
export const pyMax = (a: PyNum, b: PyNum): PyNum => (b.v > a.v ? b : a);

/**
 * Rounds to 2 decimals exactly like Python's `round(x, 2)`. Exact halves go to
 * the even neighbour, which differs from JavaScript's `toFixed` in rare cases.
 * @example
 * ```ts
 * pyRound2(0.125); // 0.12 (Python), where toFixed would give 0.13
 * ```
 */
export function pyRound2(x: number): number {
  const scaled = x * 100;
  const floor = Math.floor(scaled);
  const diff = scaled - floor;
  // exact ties only happen for values with few binary digits; detect them exactly
  if (diff === 0.5 && Number.isInteger(x * 8)) {
    return (floor % 2 === 0 ? floor : floor + 1) / 100;
  }
  return Number(x.toFixed(2));
}

/** Python's text form of a number. */
function pyNumber(n: PyNum): string {
  if (n.int) return String(Math.trunc(n.v));
  const s = String(n.v);
  if (/e/i.test(s)) throw new Error(`Unsupported float for version hash: ${s}`);
  return Number.isInteger(n.v) ? `${s}.0` : s;
}

/** Python's text form of a string (non-ASCII characters written as `\uXXXX`). */
function pyString(s: string): string {
  return JSON.stringify(s).replace(/[\u0080-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}

/** Values {@link pyDumps} can write. Plain numbers are written as whole numbers. */
export type PyJson = string | number | null | PyNum | PyJson[];

/**
 * Writes a value exactly like Python's `json.dumps` with default settings.
 * @example
 * ```ts
 * pyDumps(["ö", 1, [pyInt(50), pyFloat(200)], null]); // '["\\u00f6", 1, [50, 200.0], null]'
 * ```
 */
export function pyDumps(v: PyJson): string {
  if (v === null) return "null";
  if (typeof v === "string") return pyString(v);
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return "[" + v.map(pyDumps).join(", ") + "]";
  return pyNumber(v);
}

/** What the version code is calculated from, for one field. */
export interface HashableField {
  /** Field name. */
  name: string;
  /** Page, 0 for the first. */
  page: number;
  /** `[left, bottom, right, top]`, already rounded to 2 decimals. */
  rect: PyNum[];
  /** Radio button value, if any. */
  value?: string;
}

/**
 * The version code of a form: the first 6 characters of the SHA-1 fingerprint of
 * `[formId, lang, [[name, page, rect, value], ...]]` written as Python would.
 * @param hasher - How to calculate SHA-1.
 * @param formId - Form id, e.g. `"ansokan"`.
 * @param lang - `"sv"` or `"en"`.
 * @param fields - Every field, in layout order.
 */
export async function geometryHash(hasher: Hasher, formId: string, lang: string, fields: HashableField[]): Promise<string> {
  const data = pyDumps([
    formId,
    lang,
    fields.map((f) => [
      f.name,
      f.page,
      f.rect,
      f.value ?? null,
    ]),
  ]);
  return (await hasher.sha1Hex(data)).slice(0, 6);
}
