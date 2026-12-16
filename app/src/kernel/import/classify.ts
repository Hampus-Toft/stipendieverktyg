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
 * **What you will find here:** the fallback attachment keyword list {@link DOC_TYPES},
 * the old paper forms {@link OLD_FORM_TYPES}, the kind names (`KIND_...`),
 * {@link kindText}, {@link runsToText}, {@link attachmentKeywords} and {@link classifyPdfText}.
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
 * identifies it. The first match wins, so order matters.
 *
 * Since ADR 0012 the committee describes these kinds on the *Dokumenttyper*
 * sheet of the definitions, and the build stores them with each form version
 * ({@link TemplateEntry.documentKinds}). This list is only the fallback for a
 * template index built before that sheet existed.
 *
 * The words are matched against the documents' own text, so they are data, not
 * user-interface text.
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
];

/**
 * Old (pre-digital) paper versions of our own forms, scanned with text or filled
 * in by hand: kind -> words. Checked after the attachment kinds. They describe
 * the app's own forms, not the applicant's documents, so they stay in code.
 */
export const OLD_FORM_TYPES: [string, string[]][] = [
  ["sjalvdeklaration", ["SJÄLVDEKLARATION", "FINACIAL DECLARATION", "FINANCIAL DECLARATION"]],
  ["ansokan", ["Ansökan nationsstipendium", "Scholarship Application"]],
  ["bevakning", ["BEVAKNINGSBLANKETT", "MONITORING FORM"]],
];
/** Kinds that are old (pre-digital) versions of our forms: flagged for manual review. */
export const OLD_FORMS = new Set(OLD_FORM_TYPES.map(([kind]) => kind));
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
 * The attachment kinds to recognise, as kind -> words, in order.
 * @param index - Every known form version.
 * @returns The PDF kinds of the most recently built form version that lists
 *   document kinds (the definitions as the committee last built them), or
 *   {@link DOC_TYPES} when no version does. Kinds that need not be a PDF are left
 *   out: the app never tries to recognise them (ADR 0012, rule 7).
 * @remarks An attachment carries no version code, so it cannot be tied to one
 *   form version before the applicant's folder is put together; the newest
 *   definitions are the committee's best description of every kind.
 */
export function attachmentKeywords(index: TemplateIndex): [string, string[]][] {
  let newest: TemplateEntry | null = null;
  for (const e of Object.values(index)) {
    if (e.documentKinds && (!newest || e.byggd > newest.byggd)) newest = e;
  }
  if (!newest) return DOC_TYPES;
  return newest.documentKinds!.filter((k) => k.pdf && k.keywords.length).map((k) => [k.key, k.keywords]);
}

/**
 * Classifies a PDF by its text.
 * @param page1 - Text of the first page (the footer code is looked for here first).
 * @param firstPages - Text of the first three pages (for keywords and the footer code).
 * @param index - Every known form version; also tells which attachment kinds exist (see {@link attachmentKeywords}).
 */
export function classifyPdfText(page1: string, firstPages: string, index: TemplateIndex): Classification {
  const m = FOOTER_RE.exec(page1) ?? FOOTER_RE.exec(firstPages);
  if (m) {
    const tid = templateId(m[1], m[2], m[3]);
    if (index[tid]) return { kind: m[1], entry: index[tid], note: null };
    return { kind: m[1], entry: null, note: msg("import-log-warning-unknownFormVersion") };
  }
  for (const [kind, words] of [...attachmentKeywords(index), ...OLD_FORM_TYPES]) {
    if (words.some((w) => firstPages.includes(w))) {
      return { kind, entry: null, note: OLD_FORMS.has(kind) ? msg("import-log-warning-oldForm") : null };
    }
  }
  return { kind: firstPages.trim() ? KIND_OTHER : KIND_SCANNED, entry: null, note: null };
}
