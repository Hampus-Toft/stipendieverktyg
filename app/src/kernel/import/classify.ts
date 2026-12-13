/**
 * # Classify files - Kernel logic (importing)
 *
 * **What it does:** decides what each submitted file is: one of our forms
 * (recognised by the code in its footer), a known kind of attachment (e.g. a
 * transcript from Ladok), an old paper form, or something a person must look at.
 *
 * **Why it exists:** applicants put all kinds of files in their folder. The
 * review workbook lists every file with its kind, and the importer warns when a
 * required attachment is missing.
 *
 * **What you will find here:** the attachment keyword list {@link DOC_TYPES},
 * the kind names (`KIND_...`), {@link kindText}, {@link runsToText} and {@link classifyPdfText}.
 *
 * @packageDocumentation
 */
import type { TextRun } from "../ports";
import { msg, type Message } from "../i18n/messages";
import {
  FOOTER_RE,
  templateId,
  type TemplateEntry,
  type TemplateIndex,
} from "../model/template";

/**
 * Attachments recognised by words in their text: kind -> words, any of which
 * identifies it. The first match wins, so order matters. To recognise a new kind
 * of attachment, add a line here (and, if forms should require it, use the
 * kind's name in the `kräver` column of the definitions).
 *
 * The words are matched against the documents' own text, so they are data, not
 * user-interface text, and they stay in the code.
 */
export const DOC_TYPES: [string, string[]][] = [
  [
    "ladok_intyg",
    [
      "Ladok",
      "ladok",
      "Resultatintyg",
      "Registreringsintyg",
      "Studieintyg",
      "Transcript of Records",
    ],
  ],
  ["personbevis", ["Personbevis", "personbevis", "Skatteverket"]],
  ["gymnasiebetyg", ["Slutbetyg", "Gymnasieexamen", "Examensbevis från gymnasie"]],
  // old paper forms (scanned with text, or filled in by hand)
  ["sjalvdeklaration", ["SJÄLVDEKLARATION", "FINACIAL DECLARATION", "FINANCIAL DECLARATION"]],
  ["ansokan", ["Ansökan nationsstipendium", "Scholarship Application"]],
  ["bevakning", ["BEVAKNINGSBLANKETT", "MONITORING FORM"]],
];
/** Kinds that are old (pre-digital) versions of our forms: flagged for manual review. */
export const OLD_FORMS = new Set(["sjalvdeklaration", "ansokan", "bevakning"]);
/** File endings treated as pictures (possibly photos of paper forms). */
export const IMAGE_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".heic",
  ".gif",
  ".tif",
  ".tiff",
  ".webp",
]);

/** A PDF with text that matched nothing. */
export const KIND_OTHER = "#other";
/** A PDF without any text: usually a scan. */
export const KIND_SCANNED = "#scanned";
/** A picture file. */
export const KIND_IMAGE = "#image";
/** Neither PDF nor picture. */
export const KIND_OTHER_FILE = "#otherFileType";
/** A PDF that could not be opened. */
export const KIND_UNREADABLE = "#unreadable";
/** Kinds that always need a person to look at them (counted in the overview). */
export const REVIEW_KINDS = [
  KIND_OTHER,
  KIND_IMAGE,
  KIND_SCANNED,
  KIND_OTHER_FILE,
  KIND_UNREADABLE,
];

/** How each `KIND_...` value is shown. They start with `#`, so they never clash with a form id or attachment kind. */
const KIND_TEXTS: Record<string, Message> = {
  [KIND_OTHER]: msg("import-workbook-text-kindOther"),
  [KIND_SCANNED]: msg("import-workbook-text-kindScanned"),
  [KIND_IMAGE]: msg("import-workbook-text-kindImage"),
  [KIND_OTHER_FILE]: msg("import-workbook-text-kindOtherFileType"),
  [KIND_UNREADABLE]: msg("import-workbook-text-kindUnreadable"),
};

/**
 * A file kind as reviewers read it: form ids and attachment kinds as they are
 * (`ansokan`, `ladok_intyg`), the `KIND_...` values translated.
 */
export function kindText(kind: string): Message | string {
  return KIND_TEXTS[kind] ?? kind;
}

/** All text of a page as one string (pieces joined, line ends kept). */
export function runsToText(runs: TextRun[]): string {
  return runs.map((r) => r.text + (r.endOfLine ? "\n" : "")).join("");
}

/** The verdict on one file. */
export interface Classification {
  /** A form id (`"ansokan"`), an attachment kind (`"ladok_intyg"`) or a `KIND_...` value. */
  kind: string;
  /** For our own forms: the matching template version. */
  entry: TemplateEntry | null;
  /** A remark for the reviewer, e.g. "unknown form version", or `null`. */
  note: Message | null;
}

/**
 * Classifies a PDF by its text.
 * @param page1 - Text of the first page (the footer code is looked for here first).
 * @param firstPages - Text of the first three pages (for keywords and the footer code).
 * @param index - Every known form version.
 */
export function classifyPdfText(page1: string, firstPages: string, index: TemplateIndex): Classification {
  const m = FOOTER_RE.exec(page1) ?? FOOTER_RE.exec(firstPages);
  if (m) {
    const tid = templateId(m[1], m[2], m[3]);
    if (index[tid]) return { kind: m[1], entry: index[tid], note: null };
    return { kind: m[1], entry: null, note: msg("import-log-warning-unknownFormVersion") };
  }
  for (const [kind, words] of DOC_TYPES) {
    if (words.some((w) => firstPages.includes(w))) {
      return { kind, entry: null, note: OLD_FORMS.has(kind) ? msg("import-log-warning-oldForm") : null };
    }
  }
  return { kind: firstPages.trim() ? KIND_OTHER : KIND_SCANNED, entry: null, note: null };
}
