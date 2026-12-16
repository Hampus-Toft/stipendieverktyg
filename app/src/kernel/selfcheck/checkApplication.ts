/**
 * # Check an application - Use case (self-check)
 *
 * **What it does:** looks at the files one applicant is about to send and
 * answers two questions: what is confirmed, what is a problem and what could
 * not be confirmed, and is the application "complete, as far as this page can
 * check"?
 *
 * **Why it exists:** the applicant self-check page (ADR 0011) runs the
 * committee's own import checks before the deadline. It reuses
 * {@link inspectFile} and {@link summariseApplicant} unchanged, so the page and
 * the import cannot drift apart; only the table in `warningResults.ts` decides
 * what each warning means for the applicant. The pure part,
 * {@link judgeApplication}, is separate so it can be tested without files.
 *
 * **What you will find here:** {@link checkApplication}, {@link judgeApplication},
 * {@link selfCheckItemsOf}, and the {@link SelfCheckReport},
 * {@link SelfCheckItem} and {@link SelfCheckResult} types.
 *
 * @packageDocumentation
 */
import {
  isMessage,
  msg,
  type Message,
  type ParamValue,
} from "../i18n/messages";
import type { TemplateIndex } from "../model/template";
import type { InspectPorts } from "../ports";
import { requiredDocuments, summariseApplicant, type ApplicantReport } from "../import/applicant";
import { inspectFile, type FileRef } from "../import/inspectFile";
import { WARNING_RESULTS, WRAPPER_WARNINGS, type WarningResult } from "./warningResults";

/**
 * The result of one item (ADR 0011, rule 3).
 *
 * - `confirmed`: certain evidence, for example a form with no warnings.
 * - `problem`: certainly wrong.
 * - `couldNotConfirm`: a guess, or something the page cannot read.
 */
export type SelfCheckResult = "confirmed" | WarningResult;

/** One line of the self-check page's list. */
export interface SelfCheckItem {
  /** What the page concluded. */
  result: SelfCheckResult;
  /**
   * What to tell the applicant: a `selfcheck-page-*` key, filled in with the
   * import warning's values. `null` only for a warning missing from the table
   * (a test prevents that); the page then shows {@link SelfCheckItem.warning}.
   */
  text: Message | null;
  /** The form id or file name the item is about, or `null` when it is about all the files. */
  about: string | null;
  /** The import warning behind the item, as the committee's import gives it, or `null` for a confirmed item. */
  warning: Message | null;
}

/** The answer for one applicant's files. */
export interface SelfCheckReport {
  /** Problems first, then points to check by hand, then what is confirmed. */
  items: SelfCheckItem[];
  /** `true` only when everything required is confirmed and nothing else was found (ADR 0011, rule 4). */
  complete: boolean;
  /** What the import learned, for the page to show details such as the form version. */
  applicant: ApplicantReport;
}

const ORDER: Record<SelfCheckResult, number> = { problem: 0, couldNotConfirm: 1, confirmed: 2 };

/**
 * Checks the files one applicant is about to send.
 *
 * @param ports - The adapters; without `scans`, scanned and photographed paper forms are not read.
 * @param index - Every known form version (from `mallar/index.json`).
 * @param files - The applicant's files, in the order they were given.
 * @returns The items and whether the application is complete. Never throws for a
 *   bad file; an unreadable file becomes an item that prevents "complete".
 */
export async function checkApplication(ports: InspectPorts, index: TemplateIndex, files: FileRef[]): Promise<SelfCheckReport> {
  const reports = [];
  for (const file of files) reports.push(await inspectFile(ports, index, file));
  return judgeApplication(summariseApplicant("", reports));
}

/**
 * Turns the import's summary of one applicant into the self-check answer.
 *
 * @remarks
 * Every import warning becomes an item, with its result from `WARNING_RESULTS`;
 * a warning missing from the table counts as `couldNotConfirm`. A digital form
 * without warnings and every required attachment found (for the form, and for
 * each ticked scholarship) are `confirmed`; a kind that need not be a PDF never
 * is. A ticked scholarship's reminder comes from the import as a warning, so it
 * is shown as `couldNotConfirm` whenever the scholarship is ticked and keeps the
 * application from being complete: the page cannot tell whether the applicant
 * has done what the reminder asks (ADR 0011, rule 8; ADR 0012, rules 3 and 7). The
 * application is complete only when at least one digital form was found, no
 * paper form was found, and there is no warning at all: every warning is either
 * a problem or something the page could not confirm.
 * @param applicant - The summary from `summariseApplicant`.
 */
export function judgeApplication(applicant: ApplicantReport): SelfCheckReport {
  const items: SelfCheckItem[] = applicant.warnings.flatMap((w) => selfCheckItemsOf(w));
  const warnedForms = new Set(items.map((i) => i.about));
  for (const f of applicant.files) {
    if (f.form && !warnedForms.has(f.form.entry.id)) {
      items.push(confirmed(msg("selfcheck-page-text-formChecked", { form: f.form.entry.id }), f.form.entry.id));
    }
  }
  // paper forms are never complete on this page, so only digital forms confirm attachments
  const forms = applicant.files.flatMap((f) => (f.form ? [f.form] : []));
  const { formKinds, byScholarship, notPdf } = requiredDocuments(forms);
  // a kind that need not be a PDF is never recognised, so it is never confirmed (ADR 0012, rule 7)
  const found = (kind: string) => !notPdf.has(kind) && kind in applicant.fileKinds;
  for (const kind of [...formKinds].sort()) {
    if (found(kind)) items.push(confirmed(msg("selfcheck-page-text-attachmentFound", { kind }), null));
  }
  for (const [scholarship, need] of byScholarship) {
    for (const kind of [...need].sort()) {
      if (found(kind)) items.push(confirmed(msg("selfcheck-page-text-scholarshipAttachmentFound", { kind, scholarship }), null));
    }
  }
  items.sort((a, b) => ORDER[a.result] - ORDER[b.result]);
  const digitalForms = applicant.files.filter((f) => f.form).length;
  const complete = digitalForms > 0 && applicant.paperForms.length === 0 && items.every((i) => i.result === "confirmed");
  return { items, complete, applicant };
}

/**
 * Turns one import warning into self-check items.
 *
 * @remarks
 * A wrapper (`{file}: {warning}` or `{form}: {warning}`) is unwrapped, and its
 * file or form is kept in {@link SelfCheckItem.about}. A wrapper around a list
 * of warnings gives one item per warning.
 * @param warning - A warning from `ApplicantReport.warnings`.
 * @param about - The file or form an outer wrapper named.
 */
export function selfCheckItemsOf(warning: Message, about: string | null = null): SelfCheckItem[] {
  if (WRAPPER_WARNINGS.includes(warning.key)) {
    const where = String(warning.params?.file ?? warning.params?.form ?? "");
    return messagesIn(warning.params?.warning).flatMap((inner) => selfCheckItemsOf(inner, where || about));
  }
  const row = WARNING_RESULTS[warning.key];
  return [
    {
      result: row?.result ?? "couldNotConfirm",
      text: row ? msg(row.text, { ...warning.params }) : null,
      about,
      warning,
    },
  ];
}

/** The messages in a wrapper's `warning` value (one message or a list). */
function messagesIn(value: ParamValue | undefined): Message[] {
  const list = Array.isArray(value) ? value : [value];
  return list.filter(isMessage);
}

/** A confirmed item. */
function confirmed(text: Message, about: string | null): SelfCheckItem {
  return {
    result: "confirmed",
    text,
    about,
    warning: null,
  };
}
