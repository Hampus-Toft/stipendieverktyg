/**
 * # Checks — Kernel logic (importing)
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

/**
 * Checks a Swedish personal identity number written as 12 digits (`YYYYMMDDNNNN`).
 *
 * @remarks
 * Accepts coordination numbers (samordningsnummer), where 60 is added to the day.
 * The last digit is checked with the Luhn formula used by the Swedish Tax Agency.
 * @param pnr - The number as typed; `""` means not given.
 * @returns `""` if fine or empty; otherwise a short Swedish description of the problem.
 * @example
 * ```ts
 * personnummerProblem("198112189876"); // ""
 * personnummerProblem("198112189875"); // "personnummer: fel kontrollsiffra"
 * ```
 */
export function personnummerProblem(pnr: string): string {
  if (!pnr) return "";
  if (pnr.length !== 12 || !/^\d+$/.test(pnr)) return "personnummer: ska vara 12 siffror";
  const y = Number(pnr.slice(0, 4));
  const m = Number(pnr.slice(4, 6));
  let d = Number(pnr.slice(6, 8));
  if (d > 60) d -= 60; // samordningsnummer
  if (!isValidDate(y, m, d)) return "personnummer: ogiltigt datum";
  let total = 0;
  for (let i = 0; i < 9; i++) {
    const n = Number(pnr[2 + i]) * (i % 2 === 0 ? 2 : 1);
    total += n > 9 ? n - 9 : n;
  }
  if ((10 - (total % 10)) % 10 !== Number(pnr[11])) return "personnummer: fel kontrollsiffra";
  return "";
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

/** One signature as shown to reviewers. */
export interface SignatureSummary {
  /** `"OK"`, `"OGILTIG"`, `"ÄNDRAD EFTER SIGNERING"` or `"FEL: …"` (see `signatureStatus`). */
  status: string;
  /** Signer's name. */
  namn: string;
  /** Signer's login or e-mail, from the certificate. */
  id: string;
  /** When signed, `"YYYY-MM-DD HH:MM"` (UTC). */
  tid: string;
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
 * @returns Warnings in Swedish; an empty list when everyone has signed correctly.
 */
export function checkRoles(values: Record<string, string>, sigs: SignatureSummary[], nWitness: number, nCert: number): string[] {
  const w: string[] = [];
  const expected = 1 + nWitness + nCert;
  if (!sigs.length) return ["inte signerad"];
  for (const s of sigs) if (s.status !== "OK") w.push(`signatur av ${s.namn || "?"}: ${s.status}`);
  if (sigs.length < expected) w.push(`${sigs.length} av ${expected} signaturer`);
  const ids = sigs.map((s) => s.id || s.namn);
  if (new Set(ids).size < ids.length) w.push("samma person har signerat mer än en gång");

  const used = new Set<number>();
  const applicant = values.namn ?? "";
  const uid = (values.uu_anvandarnamn ?? "").trim().toLowerCase();
  const appIdx = sigs.findIndex((s) => (uid && s.id.toLowerCase().includes(uid)) || samePerson(s.namn, applicant));
  if (appIdx >= 0) used.add(appIdx);
  else w.push(`sökanden (${applicant || "namn saknas"}) har inte signerat`);

  for (let i = 1; i <= nWitness; i++) {
    const name = values[`vittne${i}_namn`] ?? "";
    if (!name) {
      w.push(`vittne ${i}: namn saknas på blanketten`);
      continue;
    }
    if (samePerson(name, applicant)) w.push(`vittne ${i} är sökanden själv`);
    const hit = sigs.findIndex((s, j) => !used.has(j) && samePerson(s.namn, name));
    if (hit >= 0) used.add(hit);
    else w.push(`vittne ${i} (${name}) har inte signerat`);
  }
  if (nCert) {
    const name = values.intygare_namn ?? "";
    const hit = sigs.findIndex((s, j) => !used.has(j) && !!name && samePerson(s.namn, name));
    if (hit >= 0) used.add(hit);
    else w.push(`intygaren (${name || "namn saknas"}) har inte signerat`);
  }
  const extra = sigs.filter((_, j) => !used.has(j)).map((s) => s.namn);
  if (extra.length && sigs.length >= expected) w.push("okänd signerare: " + extra.join(", "));
  return w;
}
