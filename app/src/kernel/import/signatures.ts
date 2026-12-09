/**
 * # Signature rules — Kernel logic (importing)
 *
 * **What it does:** decides what the facts about a signature *mean* (OK, invalid,
 * changed after signing) and formats signatures for the review workbook.
 *
 * **Why it is separate from the signature adapter:** the adapter (`PKI.js`) only
 * reports facts. The judgement lives here, in our own code, where it is easy to
 * read, test and change, and where a new signature library cannot change it by
 * accident.
 *
 * **What you will find here:** {@link signatureStatus}, {@link summarise},
 * {@link formatSigningTime}, {@link signatureCountText} and {@link signerListText}.
 *
 * @packageDocumentation
 */
import type { SignatureFacts } from "../ports";
import type { SignatureSummary } from "./checks";

/**
 * The status of one signature, as shown to reviewers:
 * - `FEL: …` — the signature could not be checked at all
 * - `OGILTIG` — the signed content was altered, or the signature is broken
 * - `OK` — covers the whole file, or everything added later was signed by someone else too
 * - `ÄNDRAD EFTER SIGNERING` — something was added after signing that nobody signed
 */
export function signatureStatus(f: SignatureFacts): string {
  if (f.error) return `FEL: ${f.error}`;
  if (!f.intact) return "OGILTIG";
  if (f.coversWholeFile || f.laterRevisionsSigned) return "OK";
  return "ÄNDRAD EFTER SIGNERING";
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
    namn: f.error ? "" : f.signerName,
    id: f.error ? "" : f.signerId,
    tid: f.error ? "" : formatSigningTime(f.signingTime),
  }));
}

/** E.g. `"2 OK av 3"`; `""` for an unsigned file. */
export function signatureCountText(sigs: SignatureSummary[]): string {
  return sigs.length ? `${sigs.filter((s) => s.status === "OK").length} OK av ${sigs.length}` : "";
}

/** One line per signer: `"Name (id) time"`. */
export function signerListText(sigs: SignatureSummary[]): string {
  return sigs.map((s) => `${s.namn} (${s.id}) ${s.tid}`.trim()).join("\n");
}
