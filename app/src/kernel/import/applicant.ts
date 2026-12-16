/**
 * # Summarise an applicant - Kernel logic (importing)
 *
 * **What it does:** combines the reports of all files in one applicant's folder
 * into one summary: which forms were found, which required attachments are
 * missing (for the form and for every ticked scholarship), which files need a
 * person to look at them, and all warnings.
 *
 * **Why it exists:** step 2 of the import (see `importTerm.ts`). The order of the
 * warnings is the same as in the original tool: per file in folder order, then
 * paper forms, then folder-level checks.
 *
 * **What you will find here:** {@link summariseApplicant}, its result
 * {@link ApplicantReport}, and {@link requirementWarnings}.
 *
 * @packageDocumentation
 */
import { msg, type Message } from "../i18n/messages";
import type { TemplateEntry } from "../model/template";
import { kindText, OLD_FORMS, REVIEW_KINDS } from "./classify";
import type { FileReport } from "./inspectFile";
import { tickWarnings } from "./inspectFile";
import type { Values } from "./readFields";
import { mergeScannedPages, scannedFormWarnings, type ScannedForm } from "./scans";

/** A paper form found in the folder, with its warnings. */
export interface PaperForm {
  /** The merged pages. */
  form: ScannedForm;
  /** Notes for the reviewer. */
  warnings: Message[];
}

/** Everything about one applicant. */
export interface ApplicantReport {
  /** The applicant's folder name. */
  folder: string;
  /** One report per file, in folder order. */
  files: FileReport[];
  /** Paper forms, merged across pages and files. */
  paperForms: PaperForm[];
  /** Forms found, e.g. "ansokan (sv)", "ansokan (sv, paper)". */
  forms: Message[];
  /** All warnings for the overview. */
  warnings: Message[];
  /** Number of files per kind (form id, attachment kind or `KIND_...` value), e.g. `{ ansokan: 1, ladok_intyg: 1 }`. */
  fileKinds: Record<string, number>;
}

/**
 * Summarises one applicant's folder.
 * @param folder - The folder's name.
 * @param files - The reports of its files, in folder order.
 */
export function summariseApplicant(folder: string, files: FileReport[]): ApplicantReport {
  const warnings: Message[] = [];
  const forms: Message[] = [];
  const types = new Map<string, number>();
  const found: { entry: TemplateEntry; values: Values }[] = [];

  for (const f of files) {
    types.set(f.kind, (types.get(f.kind) ?? 0) + 1);
    if (f.notes.length && f.noteIsWarning) warnings.push(msg("import-log-warning-aboutFile", { file: f.name, warning: f.notes }));
    if (f.form) {
      const { entry } = f.form;
      warnings.push(...f.form.warnings.map((w) => msg("import-log-warning-aboutForm", { form: entry.id, warning: w })));
      found.push(f.form);
      forms.push(msg("import-workbook-text-formDigital", { form: entry.id, lang: entry.lang }));
    }
  }

  const paperForms = mergeScannedPages(files.flatMap((f) => f.paperPages.map((result) => ({ file: f.name, result })))).map((form) => {
    const w = [...scannedFormWarnings(form), ...tickWarnings(form.values)];
    warnings.push(...w.map((x) => msg("import-log-warning-aboutForm", { form: form.entry.id, warning: x })));
    found.push(form);
    forms.push(msg("import-workbook-text-formPaper", { form: form.entry.id, lang: form.entry.lang }));
    return { form, warnings: w };
  });

  if (!forms.length && ![...types.keys()].some((k) => OLD_FORMS.has(k))) warnings.push(msg("import-log-warning-noFormFound"));
  warnings.push(...requirementWarnings(found, new Set(types.keys())));
  for (const k of REVIEW_KINDS) {
    if (types.has(k)) warnings.push(msg("import-log-warning-filesToReview", { count: types.get(k)!, kind: kindText(k) }));
  }
  return {
    folder,
    files,
    paperForms,
    forms,
    warnings,
    fileKinds: Object.fromEntries(types),
  };
}

/**
 * What is missing, or must be checked by hand, among the documents the applicant's
 * forms require: the union of each form's `kräver` and the requirements of every
 * scholarship ticked on it (`stip_<key>` = `X`), plus the reminders of the
 * ticked scholarships for the reviewer (ADR 0012, rules 3 and 7).
 *
 * @param forms - The applicant's forms (digital and paper) with their answers.
 * @param kinds - The kinds of the applicant's files. Each file counts as one kind.
 * @returns In this order: missing kinds the forms require; kinds that must be
 *   checked by hand because they need not be a PDF; the same two for ticked
 *   scholarships (a kind the form already requires is not repeated); and the
 *   reminders, in the form's language.
 */
export function requirementWarnings(forms: { entry: TemplateEntry; values: Values }[], kinds: Set<string>): Message[] {
  const notPdf = new Set(forms.flatMap(({ entry }) => entry.documentKinds ?? []).filter((k) => !k.pdf).map((k) => k.key));
  const formKinds = new Set(forms.flatMap(({ entry }) => entry.kraver ?? []));
  const byScholarship = new Map<string, Set<string>>();
  const reminders: Message[] = [];
  for (const { entry, values } of forms) {
    for (const rule of entry.scholarshipRules ?? []) {
      if (values[`stip_${rule.key}`] !== "X") continue;
      const need = byScholarship.get(rule.key) ?? new Set<string>();
      rule.requires.filter((k) => !formKinds.has(k)).forEach((k) => need.add(k));
      byScholarship.set(rule.key, need);
      const reminder = entry.lang === "en" ? rule.reminderEn : rule.reminderSv;
      if (reminder) reminders.push(msg("import-log-warning-scholarshipReminder", { scholarship: rule.key, reminder }));
    }
  }
  const out: Message[] = [];
  for (const kind of [...formKinds].sort()) {
    if (notPdf.has(kind)) out.push(msg("import-log-warning-attachmentNotChecked", { kind }));
    else if (!kinds.has(kind)) out.push(msg("import-log-warning-missingAttachment", { kind }));
  }
  for (const [scholarship, need] of [...byScholarship].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    for (const kind of [...need].sort()) {
      if (notPdf.has(kind)) out.push(msg("import-log-warning-scholarshipAttachmentNotChecked", { kind, scholarship }));
      else if (!kinds.has(kind)) out.push(msg("import-log-warning-missingScholarshipAttachment", { kind, scholarship }));
    }
  }
  const seen = new Set<string>();
  return [...out, ...reminders.filter((r) => !seen.has(JSON.stringify(r)) && seen.add(JSON.stringify(r)))];
}
