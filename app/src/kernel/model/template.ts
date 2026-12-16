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
 * still be read. Add only optional keys, so older entries still load.
 *
 * **What you will find here:** {@link TemplateEntry}, {@link TemplateIndex},
 * {@link FieldPlacement}, {@link ScanMarkInfo}, {@link DocumentKind}, {@link ScholarshipRule}, and the footer code helpers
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
   * Where the scan markers are. Present when the PDF was built with scan marks;
   * absent when it was built without them, so a paper copy of that version
   * cannot be read.
   */
  scan?: ScanMarkInfo;
  /**
   * The kinds of document an applicant can attach, from the *Dokumenttyper*
   * sheet of the definitions when this version was built. Absent when the
   * definitions had no such sheet (or it was empty); the importer then uses the
   * list in code (`DOC_TYPES` in `kernel/import/classify.ts`).
   */
  documentKinds?: DocumentKind[];
  /**
   * What the scholarships an applicant can tick on this version ask for, from
   * the *Stipendier* sheet's `kräver` and `påminnelse_*` columns when this
   * version was last built (ADR 0012). Only scholarships with a requirement or a
   * reminder are listed; absent when there are none.
   */
  scholarshipRules?: ScholarshipRule[];
}

/** What one scholarship asks of the applicant who ticks it (ADR 0012, rules 2 and 3). */
export interface ScholarshipRule {
  /** The scholarship's key; its tick box on the form is the field `stip_<key>`. */
  key: string;
  /** Document kinds the applicant must attach when ticking it, e.g. `["personbevis"]`. */
  requires: string[];
  /** Reminder for the applicant, in Swedish (may be empty). */
  reminderSv: string;
  /** Reminder for the applicant, in English (falls back to the Swedish one; may be empty). */
  reminderEn: string;
}

/** One kind of document an applicant can attach, from the *Dokumenttyper* sheet (ADR 0012). */
export interface DocumentKind {
  /** Key used in the `kräver` columns, e.g. `"personbevis"`. */
  key: string;
  /** Swedish name shown to people. */
  sv: string;
  /** English name shown to people (falls back to the Swedish one). */
  en: string;
  /** Words, any of which in a document's text identifies the kind. */
  keywords: string[];
  /**
   * `true`: the proof must be a PDF and is recognised by its keywords.
   * `false`: any file format is accepted (e.g. a screenshot), and the app never
   * tries to recognise it.
   */
  pdf: boolean;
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
