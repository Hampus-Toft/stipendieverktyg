/**
 * # Summarise an applicant — Kernel logic (importing)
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
import { OLD_FORMS, REVIEW_KINDS } from "./classify";
import type { FileReport } from "./inspectFile";
import { tickWarnings } from "./inspectFile";
import { mergeScannedPages, scannedFormWarnings, type ScannedForm } from "./scans";

/** A paper form found in the folder, with its warnings. */
export interface PaperForm {
  /** The merged pages. */
  form: ScannedForm;
  /** Notes for the reviewer, in Swedish. */
  warnings: string[];
}

/** Everything about one applicant. */
export interface ApplicantReport {
  /** The applicant's folder name. */
  folder: string;
  /** One report per file, in folder order. */
  files: FileReport[];
  /** Paper forms, merged across pages and files. */
  paperForms: PaperForm[];
  /** Forms found, e.g. `"ansokan (sv)"`, `"ansokan (sv, papper)"`. */
  forms: string[];
  /** All warnings for the overview, in Swedish. */
  warnings: string[];
  /** Count of files per kind, e.g. `"ansokan: 1, ladok_intyg: 1"`. */
  fileTypes: string;
}

/**
 * Summarises one applicant's folder.
 * @param folder - The folder's name.
 * @param files - The reports of its files, in folder order.
 */
export function summariseApplicant(folder: string, files: FileReport[]): ApplicantReport {
  const warnings: string[] = [];
  const forms: string[] = [];
  const types = new Map<string, number>();
  const required = new Set<string>();

  for (const f of files) {
    types.set(f.kind, (types.get(f.kind) ?? 0) + 1);
    if (f.note && f.noteIsWarning) warnings.push(`${f.name}: ${f.note}`);
    if (f.form) {
      const { entry } = f.form;
      warnings.push(...f.form.warnings.map((w) => `${entry.id}: ${w}`));
      entry.kraver?.forEach((k) => required.add(k));
      forms.push(`${entry.id} (${entry.lang})`);
    }
  }

  const paperForms = mergeScannedPages(files.flatMap((f) => f.paperPages.map((result) => ({ file: f.name, result })))).map((form) => {
    const w = [...scannedFormWarnings(form), ...tickWarnings(form.values)];
    warnings.push(...w.map((x) => `${form.entry.id}: ${x}`));
    form.entry.kraver?.forEach((k) => required.add(k));
    forms.push(`${form.entry.id} (${form.entry.lang}, papper)`);
    return { form, warnings: w };
  });

  if (!forms.length && ![...types.keys()].some((k) => OLD_FORMS.has(k))) warnings.push("ingen blankett hittad i mappen");
  for (const req of [...required].sort()) if (!types.has(req)) warnings.push(`saknar ${req}`);
  for (const k of REVIEW_KINDS) if (types.has(k)) warnings.push(`${types.get(k)} fil(er) av typen '${k}' att granska`);

  const fileTypes = [...types.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([k, v]) => `${k}: ${v}`)
    .join(", ");
  return { folder, files, paperForms, forms, warnings, fileTypes };
}
