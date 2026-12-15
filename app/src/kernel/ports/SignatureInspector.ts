/**
 * # SignatureInspector - Port (interface)
 *
 * **What it does:** looks at the digital signatures inside a PDF (applicants and
 * witnesses sign the forms with eduSign) and reports who signed, when, and
 * whether the signed content is untouched.
 *
 * **Why it is a port:** checking signatures needs cryptography and a parser for
 * the signature format (CMS/PKCS #7). Those come from a third-party library.
 * The port keeps that library out of the code that decides what the facts
 * mean. That decision lives in `kernel/import/signatures.ts`.
 *
 * **What you will find here:** the {@link SignatureInspector} interface and the
 * {@link SignatureFacts} it reports.
 *
 * **Implemented by:** `adapters/pkijs/PkijsSignatureInspector.ts` (PKI.js).
 *
 * @packageDocumentation
 */

/**
 * Plain facts about one signature. The adapter only reports facts; it never
 * decides "OK" or "not OK".
 */
export interface SignatureFacts {
  /** Name in the signer's certificate: common name, else first + last name, else organisation. */
  signerName: string;
  /**
   * The certificate's serial-number field. eduSign puts the signer's login
   * there (e.g. `abcd1234@user.uu.se`), which is how the applicant is
   * recognised. Empty if missing.
   */
  signerId: string;
  /** When the signer says they signed (stated inside the signature), or `null`. */
  signingTime: Date | null;
  /**
   * `true` when the signed part of the file is exactly what was signed and the
   * signature itself is mathematically valid for the signer's certificate.
   */
  intact: boolean;
  /**
   * `true` when the signed part of the file still has the fingerprint stored
   * inside the signature, so nothing that was signed has been changed. This is
   * checked even when the signature itself cannot be verified (`intact` is
   * `false`), for example because the signature uses a format the crypto
   * library does not accept.
   */
  contentUnchanged: boolean;
  /** `true` when the signature covers the whole file (nothing was added afterwards). */
  coversWholeFile: boolean;
  /**
   * `true` when everything added after this signature was itself signed by a
   * later signature whose signed content is unchanged. This is normal when several people sign one after
   * another: the applicant first, then the witnesses.
   */
  laterRevisionsSigned: boolean;
  /** Set when this signature could not be checked at all: a short error name. */
  error?: string;
}

/** Reports the signatures in a PDF. */
export interface SignatureInspector {
  /**
   * Lists the signatures, earliest first.
   * @param bytes - The PDF file's contents.
   * @returns One entry per signature; an empty list if the file is unsigned.
   *   A signature that cannot be checked gives an entry with `error` set.
   * @throws Only if the file as a whole cannot be read.
   */
  inspect(bytes: Uint8Array): Promise<SignatureFacts[]>;
}
