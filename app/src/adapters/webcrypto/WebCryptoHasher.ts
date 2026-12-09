/**
 * # WebCryptoHasher — Adapter for the `Hasher` port
 *
 * **Library:** none. Uses the Web Crypto API, a standard built into browsers,
 * the app's web view and Node.
 *
 * **What it does:** SHA-1 fingerprints, from which form version codes are made.
 * (SHA-1 is not used for security here, only as a stable fingerprint.)
 *
 * **What you will find here:** {@link WebCryptoHasher}.
 *
 * @packageDocumentation
 */
import type { Hasher } from "../../kernel/ports";

/** SHA-1 with the platform's Web Crypto API. */
export class WebCryptoHasher implements Hasher {
  async sha1Hex(text: string): Promise<string> {
    const digest = await globalThis.crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
}
