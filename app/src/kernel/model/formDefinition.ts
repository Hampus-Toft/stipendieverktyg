/**
 * # Form definitions - Model
 *
 * **What it is:** the description of every form a project builds, as the app
 * keeps it in `blanketter.json` (ADR 0015): the forms and their rows, the
 * texts several forms share, the scholarships applicants can tick, and the
 * kinds of document they attach.
 *
 * **Why it exists:** the form designer edits these definitions, the build
 * reads them, and the file stores them. One typed model lets all three agree,
 * and lets the compiler catch a misspelled property instead of a user finding
 * a broken form.
 *
 * **Texts in two languages:** every text people read is a {@link LocalText}
 * with a Swedish and an English version. An empty English text means "use the
 * Swedish one" (the build warns about it), except for scholarships, where an
 * empty English name leaves the scholarship off the English forms.
 *
 * **What you will find here:** {@link FormDefinitions}, {@link FormDefinition},
 * {@link FormRow}, {@link RowType}, {@link ROW_TYPES}, {@link LINE_ROW_TYPES}, {@link ROW_PROPERTIES}, {@link RowChoice},
 * {@link LocalText}, {@link SharedText}, {@link Scholarship} and
 * {@link SCHEMA_VERSION}.
 *
 * @packageDocumentation
 */
import type { Message } from "../i18n/messages";
import type { DocumentKind } from "./template";

/**
 * The version of the file format this code reads and writes. Raise it when a
 * change would make an older app misread a newer file.
 */
export const SCHEMA_VERSION = 1;

/**
 * Every kind of row a form can have, in the order the designer offers them.
 * - one field on a line, which can share the line with the row before (`sameLine`):
 *   `text`, `digits` (one box per digit), `date`, `amount` (in kr), `checkbox`, `choice` (choose one)
 * - blocks: `multiline` (a large text box), `checklist` (tick boxes in columns),
 *   `scholarshipList` (one tick box per scholarship), `table`, `columnHeadings`
 * - text and layout: `heading`, `paragraph`, `boldText`, `smallText`, `space`, `pageBreak`
 * - signing: `signature` (who must sign), `witnesses` (one line per witness)
 */
export const ROW_TYPES = [
  "text",
  "digits",
  "date",
  "amount",
  "checkbox",
  "choice",
  "multiline",
  "checklist",
  "scholarshipList",
  "table",
  "columnHeadings",
  "heading",
  "paragraph",
  "boldText",
  "smallText",
  "space",
  "pageBreak",
  "signature",
  "witnesses",
] as const;

/** One kind of row, see {@link ROW_TYPES}. */
export type RowType = (typeof ROW_TYPES)[number];

/** Row types that make one field and can share a line with the row before them (`sameLine`). */
export const LINE_ROW_TYPES: ReadonlySet<RowType> = new Set<RowType>([
  "text",
  "digits",
  "date",
  "amount",
  "checkbox",
  "choice",
]);

/** A property of a row that some row types use (every row has a `type`; `note` is allowed on every row). */
export type RowProperty =
  | "key"
  | "text"
  | "help"
  | "choices"
  | "width"
  | "columnWidths"
  | "lines"
  | "columns"
  | "height"
  | "maxLength"
  | "sameLine";

/** The properties a line field (see {@link LINE_ROW_TYPES}) uses. */
const LINE_FIELD: readonly RowProperty[] = [
  "key",
  "text",
  "help",
  "sameLine",
];

/**
 * Which properties each row type uses; the layout ignores the others. The
 * form designer shows only these, and drops the others when a row's type changes.
 */
export const ROW_PROPERTIES: Readonly<Record<RowType, readonly RowProperty[]>> = {
  text: [...LINE_FIELD, "width", "maxLength"],
  digits: [...LINE_FIELD, "maxLength"],
  date: LINE_FIELD,
  amount: [...LINE_FIELD, "maxLength"],
  checkbox: LINE_FIELD,
  choice: [...LINE_FIELD, "choices"],
  multiline: [
    "key",
    "text",
    "help",
    "lines",
  ],
  checklist: [
    "key",
    "text",
    "choices",
    "columns",
  ],
  scholarshipList: ["text", "columns"],
  table: [
    "key",
    "text",
    "choices",
    "columnWidths",
    "lines",
  ],
  columnHeadings: ["choices", "columnWidths"],
  heading: ["text"],
  paragraph: ["text"],
  boldText: ["text"],
  smallText: ["text"],
  space: ["height"],
  pageBreak: [],
  signature: [],
  witnesses: ["text"],
};

/** A text in both languages. `en` may be empty: the Swedish text is used then. */
export interface LocalText {
  /** Swedish. */
  sv: string;
  /** English; empty means "use the Swedish text". */
  en: string;
}

/**
 * One option of a `choice` or `checklist` row, or one column of a `table` or
 * `columnHeadings` row.
 */
export interface RowChoice {
  /**
   * Part of the field name: a `choice` stores it as the answer, a `checklist`
   * names its tick box `<row key>_<key>`, a `table` its cells
   * `<row key>_<row number>_<key>`. Empty for `columnHeadings`, which make no fields.
   */
  key: string;
  /** Swedish text. */
  sv: string;
  /** English text; empty means "use the Swedish text". */
  en: string;
}

/**
 * One row of a form. Which properties a row uses depends on its {@link RowType};
 * the others are left out.
 */
export interface FormRow {
  /** What kind of row this is. */
  type: RowType;
  /**
   * The field name, for rows that make fields: lower-case `a-z`, digits and `_`.
   * It becomes a column in the review workbook.
   */
  key?: string;
  /** The label, heading or paragraph text. */
  text?: LocalText;
  /** A short help text shown beside or below the field. */
  help?: LocalText;
  /** The options of a `choice` or `checklist`, or the columns of a `table` or `columnHeadings`. */
  choices?: RowChoice[];
  /** Width of a `text` field, in percent of the space right of the labels. Without it the field fills the line. */
  width?: number;
  /** Widths of the columns of a `table` or `columnHeadings`, in percent, one per column. */
  columnWidths?: number[];
  /** Lines of a `multiline` box, or rows of a `table` (3 if left out). */
  lines?: number;
  /** Columns of a `checklist` or `scholarshipList` (2 if left out). */
  columns?: number;
  /** Height of a `space`, in points (10 if left out). */
  height?: number;
  /** Most characters a field takes; required for `digits` (one box each). */
  maxLength?: number;
  /** Put this field on the same line as the field before it. */
  sameLine?: boolean;
  /** A note for whoever maintains the form. Never printed. */
  note?: string;
  /**
   * Where this came from, for messages, while the build still converts the
   * definitions workbook: its sheet and row (`"ansokan row 14"`). Never saved
   * in `blanketter.json`; without it, messages count rows from 1. Removed
   * together with the workbook (#150).
   */
  source?: Message;
}

/** One form, built as one PDF per language. */
export interface FormDefinition {
  /** Short id, e.g. `"ansokan"`: lower-case `a-z`, digits and `_`. Printed in the footer and stored with each built version. */
  id: string;
  /** `false` leaves the form out of the build. */
  included: boolean;
  /** The title at the top of the first page. */
  title: LocalText;
  /** The PDF's file name in `blanketter/`, without `.pdf`. */
  fileName: LocalText;
  /** How many witnesses must sign (0 for none; then the form has no `witnesses` row). */
  witnesses: number;
  /** How many certifiers (a department or its head) must sign. */
  certifiers: number;
  /** Document kinds or other forms an applicant must send with this form (ADR 0012). */
  requires: string[];
  /** Width of the label column on the left, in points (150 is usual). */
  labelWidth: number;
  /** The rows, top to bottom. */
  rows: FormRow[];
  /**
   * Where this came from, for messages, while the build still converts the
   * definitions workbook: its sheet and row (`"ansokan row 14"`). Never saved
   * in `blanketter.json`; without it, messages count rows from 1. Removed
   * together with the workbook (#150).
   */
  source?: Message;
}

/** A text forms can use anywhere as `{key}`, such as the nation's name or the footer. */
export interface SharedText {
  /** The name used in `{key}`: lower-case `a-z`, digits and `_`. */
  key: string;
  /** Swedish text. */
  sv: string;
  /** English text; empty means "use the Swedish text". */
  en: string;
  /** A note for whoever maintains the texts. Never printed. */
  note?: string;
}

/** A scholarship applicants can tick on a `scholarshipList` row. */
export interface Scholarship {
  /** Short name; the tick box is called `stip_<key>`. */
  key: string;
  /** Swedish name. */
  sv: string;
  /** English name; empty leaves the scholarship off the English forms. */
  en: string;
  /** Document kinds or forms an applicant who ticks it must send (ADR 0012). */
  requires: string[];
  /** A reminder for applicants who tick it, e.g. which proof is accepted. */
  reminder: LocalText;
  /**
   * Where this came from, for messages, while the build still converts the
   * definitions workbook: its sheet and row (`"ansokan row 14"`). Never saved
   * in `blanketter.json`; without it, messages count rows from 1. Removed
   * together with the workbook (#150).
   */
  source?: Message;
}

/** Everything in `blanketter.json`. */
export interface FormDefinitions {
  /** The file format's version, {@link SCHEMA_VERSION}. */
  schemaVersion: number;
  /** The forms, in build order. */
  forms: FormDefinition[];
  /** Texts the forms share. */
  sharedTexts: SharedText[];
  /** Scholarships, in the order they are listed on the forms. */
  scholarships: Scholarship[];
  /**
   * Kinds of document applicants attach (ADR 0012). Empty: the importer uses
   * the list built into the app.
   */
  documentKinds: DocumentKind[];
}
