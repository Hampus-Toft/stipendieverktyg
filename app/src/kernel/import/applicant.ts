/**
 * # Summarise an applicant - Kernel logic (importing)
 *
 * **What it does:** combines the reports of all files in one applicant's folder
 * into one summary: which forms were found, which required attachments are
 * missing, which files need a person to look at them, and all warnings.
 *
 * **Why it exists:** step 2 of the import (see `importTerm.ts`). The order of the
 * warnings is the same as in the original tool: per file in folder order, then
 * paper forms, then folder-level checks.
 *
 * **What you will find here:** {@link summariseApplicant} and its result
 * {@link ApplicantReport}.
 *
 * @packageDocumentation
 */
import { msg, type Message } from "../i18n/messages";
import { kindText, OLD_FORMS, REVIEW_KINDS } from "./classify";
import type { FileReport } from "./inspectFile";
import { tickWarnings } from "./inspectFile";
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
  const required = new Set<string>();

  for (const f of files) {
    types.set(f.kind, (types.get(f.kind) ?? 0) + 1);
    if (f.notes.length && f.noteIsWarning) warnings.push(msg("import-log-warning-aboutFile", { file: f.name, warning: f.notes }));
    if (f.form) {
      const { entry } = f.form;
      warnings.push(...f.form.warnings.map((w) => msg("import-log-warning-aboutForm", { form: entry.id, warning: w })));
      entry.kraver?.forEach((k) => required.add(k));
      forms.push(msg("import-workbook-text-formDigital", { form: entry.id, lang: entry.lang }));
    }
  }

  const paperForms = mergeScannedPages(files.flatMap((f) => f.paperPages.map((result) => ({ file: f.name, result })))).map((form) => {
    const w = [...scannedFormWarnings(form), ...tickWarnings(form.values)];
    warnings.push(...w.map((x) => msg("import-log-warning-aboutForm", { form: form.entry.id, warning: x })));
    form.entry.kraver?.forEach((k) => required.add(k));
    forms.push(msg("import-workbook-text-formPaper", { form: form.entry.id, lang: form.entry.lang }));
    return { form, warnings: w };
  });

  if (!forms.length && ![...types.keys()].some((k) => OLD_FORMS.has(k))) warnings.push(msg("import-log-warning-noFormFound"));
  for (const req of [...required].sort()) if (!types.has(req)) warnings.push(msg("import-log-warning-missingAttachment", { kind: req }));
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
