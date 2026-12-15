/**
 * # Signature rules - Kernel logic (importing)
 *
 * **What it does:** decides what the facts about a signature *mean* (OK, invalid,
 * changed after signing) and describes signatures for the review workbook.
 *
 * **Why it is separate from the signature adapter:** the adapter (`PKI.js`) only
 * reports facts. The judgement lives here, in our own code, where it is easy to
 * read, test and change, and where a new signature library cannot change it by
 * accident.
 *
 * **What you will find here:** {@link signatureStatus}, {@link signatureStatusText}, {@link summarise},
 * {@link formatSigningTime}, {@link signatureCountText} and {@link signerListText}.
 *
 * @packageDocumentation
 */
import type { SignatureFacts } from "../ports";
import { msg, type Message } from "../i18n/messages";
import type { SignatureStatus, SignatureSummary } from "./checks";

/**
 * The verdict on one signature:
 * - `error`: the signature could not be checked at all
 * - `invalid`: the signed content was altered
 * - `changedAfterSigning`: something was added after signing that nobody signed
 * - `unverified`: the signed content is unchanged, but the signature itself could
 *   not be verified (eduSign's signatures, issue #93); a person checks it in
 *   eduSign's validation service
 * - `ok`: verified, and it covers the whole file, or everything added later was signed too
 */
export function signatureStatus(f: SignatureFacts): SignatureStatus {
  if (f.error) return "error";
  if (!f.intact && !f.contentUnchanged) return "invalid";
  if (!f.coversWholeFile && !f.laterRevisionsSigned) return "changedAfterSigning";
  if (!f.intact) return "unverified";
  return "ok";
}

/** The status as reviewers read it, e.g. "OK", "INVALID", "CHECK IN EDUSIGN" or "ERROR: TypeError". */
export function signatureStatusText(s: SignatureSummary): Message {
  switch (s.status) {
    case "ok": return msg("import-workbook-text-signatureOk");
    case "invalid": return msg("import-workbook-text-signatureInvalid");
    case "changedAfterSigning": return msg("import-workbook-text-signatureChanged");
    case "unverified": return msg("import-workbook-text-signatureUnverified");
    case "error": return msg("import-workbook-text-signatureError", { error: s.error });
  }
}

/** A signing time as `"YYYY-MM-DD HH:MM"` in UTC (as the original tool showed it); `""` if unknown. */
export function formatSigningTime(d: Date | null): string {
  if (!d) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/** Turns signature facts into what the review workbook shows. */
export function summarise(facts: SignatureFacts[]): SignatureSummary[] {
  return facts.map((f) => ({
    status: signatureStatus(f),
    error: f.error ?? "",
    name: f.error ? "" : f.signerName,
    id: f.error ? "" : f.signerId,
    time: f.error ? "" : formatSigningTime(f.signingTime),
  }));
}

/** E.g. "2 OK of 3"; `""` for an unsigned file. */
export function signatureCountText(sigs: SignatureSummary[]): Message | string {
  return sigs.length ? msg("import-workbook-text-signatureCount", { ok: sigs.filter((s) => s.status === "ok").length, total: sigs.length }) : "";
}

/** One line per signer: `"Name (id) time"`. */
export function signerListText(sigs: SignatureSummary[]): string {
  return sigs.map((s) => `${s.name} (${s.id}) ${s.time}`.trim()).join("\n");
}
