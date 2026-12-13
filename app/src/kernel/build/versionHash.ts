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
 * **How it is calculated:** the field list is written as plain JSON and
 * fingerprinted with SHA-1. Coordinates are rounded to 2 decimals by
 * {@link roundCoordinate} before they are stored, so a position that differs
 * only by floating-point noise gives the same code.
 *
 * **What you will find here:** {@link roundCoordinate}, {@link HashableField}
 * and {@link geometryHash}.
 *
 * @packageDocumentation
 */
import type { Hasher } from "../ports";

/**
 * Rounds a coordinate to 2 decimals (a hundredth of a point), the precision
 * stored in the template index and fingerprinted by {@link geometryHash}.
 * @param x - A coordinate in points.
 * @returns `x` rounded to 2 decimals.
 * @example
 * ```ts
 * roundCoordinate(696.8897637795277); // 696.89
 * ```
 */
export function roundCoordinate(x: number): number {
  return Number(x.toFixed(2));
}

/** What the version code is calculated from, for one field. */
export interface HashableField {
  /** Field name. */
  name: string;
  /** Page, 0 for the first. */
  page: number;
  /** `[left, bottom, right, top]`, already rounded with {@link roundCoordinate}. */
  rect: number[];
  /** Radio button value, if any. */
  value?: string;
}

/**
 * The version code of a form: the first 6 characters of the SHA-1 fingerprint of
 * `[formId, lang, [[name, page, rect, value], ...]]` written as JSON.
 * @param hasher - How to calculate SHA-1.
 * @param formId - Form id, e.g. `"ansokan"`.
 * @param lang - `"sv"` or `"en"`.
 * @param fields - Every field, in layout order.
 * @returns The six-character version code.
 */
export async function geometryHash(hasher: Hasher, formId: string, lang: string, fields: HashableField[]): Promise<string> {
  const data = JSON.stringify([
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
