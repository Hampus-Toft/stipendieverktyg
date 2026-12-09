/**
 * # Hasher — Port (interface)
 *
 * **What it does:** calculates a SHA-1 fingerprint of a text. The program uses
 * the first six characters of it as the *version code* of a form (for example
 * `848631`). The code changes whenever a field moves, so the importer always
 * knows exactly which layout it is reading.
 *
 * **Why it is a port:** cryptographic hashing is a platform service; keeping it
 * behind a port keeps the core of the program free of platform code.
 *
 * **What you will find here:** the {@link Hasher} interface.
 *
 * **Implemented by:** `adapters/webcrypto/WebCryptoHasher.ts` (the standard
 * Web Crypto API, available both in the app and in Node).
 *
 * @packageDocumentation
 */

/** Calculates fingerprints. */
export interface Hasher {
  /**
   * SHA-1 fingerprint of a text.
   * @param text - Any text; it is encoded as UTF-8 first.
   * @returns 40 lower-case hexadecimal characters.
   */
  sha1Hex(text: string): Promise<string>;
}
