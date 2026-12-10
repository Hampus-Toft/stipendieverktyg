/**
 * # Template index - Model (shared types)
 *
 * **What it is:** the format of `mallar/index.json`. Every time forms are built,
 * the builder records, for each form version, where every field sits on the
 * page. The importer later uses this record to recognise a submitted form and
 * to read its answers, even after eduSign has flattened the fields into plain
 * text.
 *
 * **Why it exists:** it is the "memory" shared by the two halves of the program.
 * Old entries are never deleted, so forms handed out before a redesign can
 * still be read. The format is the same as in the original Python tool, so
 * either tool can read the other's index.
 *
 * **What you will find here:** {@link TemplateEntry}, {@link TemplateIndex},
 * {@link FieldPlacement}, {@link ScanMarkInfo}, and the footer code helpers
 * {@link footerTag} and {@link FOOTER_RE}.
 *
 * @packageDocumentation
 */

/**
 * Kind of field, as recorded in the index:
 * `text` (one line), `comb` (one character per box), `multiline`,
 * `check` (tick box) and `radio` (one button of a group).
 */
export type FieldKind = "text" | "comb" | "multiline" | "check" | "radio";

/** Where one field (or one radio button) sits. */
export interface FieldPlacement {
  /** Field name; also the column name in the review workbook. */
  name: string;
  /** What kind of field. */
  kind: FieldKind;
  /** Page number, 0 for the first page. */
  page: number;
  /** `[left, bottom, right, top]` in PDF points, rounded to 2 decimals. */
  rect: [number, number, number, number];
  /** For radio buttons: the value this button stands for (e.g. `"ht"`). */
  value?: string;
}

/** Everything the importer needs to know about one form version. */
export interface TemplateEntry {
  /** Form id from the definitions, e.g. `"ansokan"`. */
  id: string;
  /** Language of this version. */
  lang: "sv" | "en";
  /** Six-character version code (see `kernel/build/versionHash.ts`). */
  hash: string;
  /** Swedish title, as written in the definitions. */
  titel: string;
  /** How many witnesses must sign. */
  vittnen: number;
  /** How many certifiers must sign. */
  intygare: number;
  /** Attachments the applicant must include, e.g. `["ladok_intyg"]`. */
  kraver: string[];
  /** When this version was built, `"YYYY-MM-DD HH:MM"`. */
  byggd: string;
  /** Every field, in layout order. */
  fields: FieldPlacement[];
  /** For radio groups: value -> Swedish label, e.g. `{ termin: { ht: "HT", vt: "VT" } }`. */
  radio_labels: Record<string, Record<string, string>>;
  /**
   * Where the scan markers are. Present when the PDF was built with markers
   * (by this app); absent for versions built by the original Python tool.
   */
  scan?: ScanMarkInfo;
}

/** Where the scan alignment markers of a form version are printed. */
export interface ScanMarkInfo {
  /** Marker family, e.g. `"DICT_4X4_50"`. */
  dictionary: string;
  /** Page width in points. */
  pageWidth: number;
  /** Page height in points. */
  pageHeight: number;
  /** Number of pages in the form. */
  pages: number;
  /** Every marker: its number, page, and four corners in points (top-left, top-right, bottom-right, bottom-left). */
  markers: { id: number; page: number; corners: [number, number][] }[];
}

/** All known form versions, keyed by `"<id>-<lang>-<hash>"`, e.g. `"ansokan-sv-848631"`. */
export type TemplateIndex = Record<string, TemplateEntry>;

/**
 * Finds the code printed in every form's footer, e.g. `GH-blankett ansokan-sv-848631`.
 * Groups: 1 = form id, 2 = language, 3 = version code.
 */
export const FOOTER_RE = /GH-blankett ([a-z0-9_]+)-(sv|en)-([0-9a-f]{6})/;

/**
 * The key of a form version in the {@link TemplateIndex}.
 * @example
 * ```ts
 * templateId("ansokan", "sv", "848631"); // "ansokan-sv-848631"
 * ```
 */
export function templateId(id: string, lang: string, hash: string): string {
  return `${id}-${lang}-${hash}`;
}

/**
 * The code printed in a form's footer. The importer finds it again with {@link FOOTER_RE}.
 * @example
 * ```ts
 * footerTag("ansokan", "sv", "848631"); // "GH-blankett ansokan-sv-848631"
 * ```
 */
export function footerTag(id: string, lang: string, hash: string): string {
  return `GH-blankett ${templateId(id, lang, hash)}`;
}
