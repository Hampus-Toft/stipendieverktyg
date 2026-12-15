/**
 * # Checks - Kernel logic (importing)
 *
 * **What it does:** checks the answers of a submitted form: is the Swedish
 * personal identity number valid, and have the applicant and every witness
 * actually signed?
 *
 * **Why it exists:** these are the checks a reviewer would otherwise do by hand
 * for every application. They are pure rules without any file or library
 * access, so they are easy to test. Ported from the original `importera.py`.
 *
 * **What you will find here:** {@link personnummerProblem}, {@link samePerson},
 * {@link checkRoles} and the {@link SignatureSummary} type.
 *
 * @packageDocumentation
 */
import { msg, type Message } from "../i18n/messages";
import { signatureStatusText } from "./signatures";

/**
 * Checks a Swedish personal identity number written as 12 digits (`YYYYMMDDNNNN`).
 *
 * @remarks
 * Accepts coordination numbers (samordningsnummer), where 60 is added to the day.
 * The last digit is checked with the Luhn formula used by the Swedish Tax Agency.
 * @param pnr - The number as typed; `""` means not given.
 * @returns `null` if fine or empty; otherwise the problem.
 * @example
 * ```ts
 * personnummerProblem("198112189876"); // null
 * personnummerProblem("198112189875"); // { key: "import-log-warning-invalidCheckDigit" }
 * ```
 */
export function personnummerProblem(pnr: string): Message | null {
  if (!pnr) return null;
  if (pnr.length !== 12 || !/^\d+$/.test(pnr)) return msg("import-log-warning-personalNumberLength");
  const y = Number(pnr.slice(0, 4));
  const m = Number(pnr.slice(4, 6));
  let d = Number(pnr.slice(6, 8));
  if (d > 60) d -= 60; // samordningsnummer
  if (!isValidDate(y, m, d)) return msg("import-log-warning-personalNumberDate");
  let total = 0;
  for (let i = 0; i < 9; i++) {
    const n = Number(pnr[2 + i]) * (i % 2 === 0 ? 2 : 1);
    total += n > 9 ? n - 9 : n;
  }
  if ((10 - (total % 10)) % 10 !== Number(pnr[11])) return msg("import-log-warning-invalidCheckDigit");
  return null;
}

/** `true` if the date exists in the calendar (leap years included). */
function isValidDate(y: number, m: number, d: number): boolean {
  if (y < 1 || y > 9999 || m < 1 || m > 12 || d < 1) return false;
  const dt = new Date(Date.UTC(2000, m - 1, 1));
  dt.setUTCFullYear(y);
  const days = new Date(Date.UTC(2000, m, 0));
  days.setUTCFullYear(y, m, 0);
  return d <= days.getUTCDate();
}

/** A name split into lower-case words, ignoring punctuation. */
function tokens(s: string): string[] {
  return (s ?? "").normalize("NFC").toLowerCase().split(/[^\p{L}\p{N}_]+/u).filter(Boolean);
}

/**
 * Do two names (probably) belong to the same person?
 *
 * @remarks
 * Every word of the shorter name must appear in the longer one, and the shorter
 * name must have at least two words (unless the names are identical). So
 * "Anna Andersson" matches "Anna Maria Andersson", but "Anna" alone matches
 * nobody, and "Karlsson" does not match "Carlsson".
 */
export function samePerson(a: string, b: string): boolean {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.length || !tb.length) return false;
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const longSet = new Set(long);
  const sameTokens = ta.length === tb.length && ta.every((t, i) => t === tb[i]);
  return short.every((t) => longSet.has(t)) && (short.length >= 2 || sameTokens);
}

/** The verdict on a signature (see `signatureStatus` in `signatures.ts`). */
export type SignatureStatus = "ok" | "invalid" | "changedAfterSigning" | "unverified" | "error";

/** One signature as shown to reviewers. */
export interface SignatureSummary {
  /** The verdict. */
  status: SignatureStatus;
  /** Why the signature could not be checked (only for status `error`), otherwise `""`. */
  error: string;
  /** Signer's name. */
  name: string;
  /** Signer's login or e-mail, from the certificate. */
  id: string;
  /** When signed, `"YYYY-MM-DD HH:MM"` (UTC). */
  time: string;
}

/**
 * Lists problems with who has signed a form.
 *
 * @remarks
 * The applicant is recognised by their university login (in the signature's
 * id) or by name; witnesses and certifiers by name. Every signature can be
 * "used" by one role only, so one person signing twice is noticed.
 * @param values - The form's answers (names of applicant, witnesses, certifier).
 * @param sigs - The signatures found in the file.
 * @param nWitness - How many witnesses the form requires.
 * @param nCert - How many certifiers the form requires.
 * @returns Warnings; an empty list when everyone has signed correctly.
 */
export function checkRoles(values: Record<string, string>, sigs: SignatureSummary[], nWitness: number, nCert: number): Message[] {
  const w: Message[] = [];
  const expected = 1 + nWitness + nCert;
  if (!sigs.length) return [msg("import-log-warning-notSigned")];
  for (const s of sigs) {
    if (s.status !== "ok") w.push(msg("import-log-warning-signatureProblem", { name: s.name || "?", status: signatureStatusText(s) }));
  }
  if (sigs.length < expected) w.push(msg("import-log-warning-tooFewSignatures", { count: sigs.length, expected }));
  const ids = sigs.map((s) => s.id || s.name);
  if (new Set(ids).size < ids.length) w.push(msg("import-log-warning-signedTwice"));

  const used = new Set<number>();
  const applicant = values.namn ?? "";
  const uid = (values.uu_anvandarnamn ?? "").trim().toLowerCase();
  const appIdx = sigs.findIndex((s) => (uid && s.id.toLowerCase().includes(uid)) || samePerson(s.name, applicant));
  if (appIdx >= 0) used.add(appIdx);
  else w.push(msg("import-log-warning-applicantNotSigned", { name: applicant || msg("import-log-text-nameMissing") }));

  for (let i = 1; i <= nWitness; i++) {
    const name = values[`vittne${i}_namn`] ?? "";
    if (!name) {
      w.push(msg("import-log-warning-witnessNameMissing", { n: i }));
      continue;
    }
    if (samePerson(name, applicant)) w.push(msg("import-log-warning-witnessIsApplicant", { n: i }));
    const hit = sigs.findIndex((s, j) => !used.has(j) && samePerson(s.name, name));
    if (hit >= 0) used.add(hit);
    else w.push(msg("import-log-warning-witnessNotSigned", { n: i, name }));
  }
  if (nCert) {
    const name = values.intygare_namn ?? "";
    const hit = sigs.findIndex((s, j) => !used.has(j) && !!name && samePerson(s.name, name));
    if (hit >= 0) used.add(hit);
    else w.push(msg("import-log-warning-certifierNotSigned", { name: name || msg("import-log-text-nameMissing") }));
  }
  const extra = sigs.filter((_, j) => !used.has(j)).map((s) => s.name);
  if (extra.length && sigs.length >= expected) w.push(msg("import-log-warning-unknownSigners", { names: extra.join(", ") }));
  return w;
}
