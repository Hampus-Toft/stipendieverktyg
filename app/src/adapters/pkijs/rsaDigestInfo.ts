/**
 * # rsaDigestInfo - Adapter helper for the `SignatureInspector` port
 *
 * **What it does:** checks an RSA signature (PKCS #1 version 1.5) by hand, for the
 * one case that Web Crypto refuses although the signature is correct.
 *
 * **Why it exists:** inside an RSA signature sits a small record called
 * `DigestInfo`: which hash function was used, and the hash itself. The hash
 * function's name may carry an empty parameter (`NULL`) or none at all; the
 * standard (RFC 8017, note 2 in section 9.2) allows both. eduSign leaves it out.
 * Web Crypto, which PKI.js uses, accepts only the form with `NULL`, so a real
 * eduSign signature was reported as broken (issue #93). This helper accepts both
 * forms and is otherwise as strict as Web Crypto: exact padding, the right hash
 * function, the right hash, nothing left over.
 *
 * **What you will find here:** {@link verifyRsaPkcs1Lenient}.
 *
 * @packageDocumentation
 */
import * as asn1js from "asn1js";
import * as pkijs from "pkijs";

/** Hash functions by their identifier, with Web Crypto's name. */
const HASHES: Record<string, string> = {
  "1.3.14.3.2.26": "SHA-1",
  "2.16.840.1.101.3.4.2.1": "SHA-256",
  "2.16.840.1.101.3.4.2.2": "SHA-384",
  "2.16.840.1.101.3.4.2.3": "SHA-512",
};

/** RSA signature algorithms that may appear in a CMS signer info: plain RSA, or RSA with SHA-1/256/384/512. */
const RSA_SIGNATURES = new Set([
  "1.2.840.113549.1.1.1",
  "1.2.840.113549.1.1.5",
  "1.2.840.113549.1.1.11",
  "1.2.840.113549.1.1.12",
  "1.2.840.113549.1.1.13",
]);

/** The `messageDigest` signed attribute. */
const MESSAGE_DIGEST = "1.2.840.113549.1.9.4";

/** Bytes to a non-negative whole number. */
function toBigInt(bytes: Uint8Array): bigint {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  return n;
}

/** A whole number to exactly `length` bytes, most significant first. */
function toBytes(n: bigint, length: number): Uint8Array {
  const out = new Uint8Array(length);
  for (let i = length - 1; i >= 0; i--) {
    out[i] = Number(n & 0xffn);
    n >>= 8n;
  }
  return out;
}

/** `base` to the power `exp`, modulo `mod`. */
function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n;
  base %= mod;
  while (exp > 0n) {
    if (exp & 1n) result = (result * base) % mod;
    base = (base * base) % mod;
    exp >>= 1n;
  }
  return result;
}

/** Two byte arrays have the same contents. */
function same(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Strips leading zero bytes (ASN.1 integers carry one when the top bit is set). */
function unsigned(bytes: Uint8Array): Uint8Array {
  let i = 0;
  while (i < bytes.length - 1 && bytes[i] === 0) i++;
  return bytes.subarray(i);
}

/** Hashes bytes with Web Crypto. */
async function digest(hash: string, data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await globalThis.crypto.subtle.digest(hash, data.slice()));
}

/**
 * Reads a `DigestInfo` record: the hash function's identifier and the hash.
 * Accepts the function with a `NULL` parameter or with none; anything else (other
 * parameters, extra bytes) gives `null`.
 */
function parseDigestInfo(der: Uint8Array): { oid: string; hash: Uint8Array } | null {
  const asn = asn1js.fromBER(der.slice().buffer as ArrayBuffer);
  if (asn.offset !== der.length || !(asn.result instanceof asn1js.Sequence)) return null;
  const [alg, hash, ...rest] = asn.result.valueBlock.value;
  if (rest.length || !(alg instanceof asn1js.Sequence) || !(hash instanceof asn1js.OctetString)) return null;
  const [oid, param, ...more] = alg.valueBlock.value;
  if (more.length || !(oid instanceof asn1js.ObjectIdentifier)) return null;
  if (param !== undefined && !(param instanceof asn1js.Null)) return null;
  return { oid: oid.valueBlock.toString(), hash: new Uint8Array(hash.valueBlock.valueHexView) };
}

/**
 * Checks the first signer of a CMS package with RSA PKCS #1 v1.5, accepting a
 * `DigestInfo` with or without the `NULL` parameter.
 *
 * @param signed - The CMS package (`SignedData`).
 * @param data - The signed bytes (the PDF's byte ranges joined).
 * @param cert - The signer's certificate.
 * @returns `true` only if the content hash matches and the RSA signature is
 *   correct; `false` for anything else, including keys that are not RSA.
 */
export async function verifyRsaPkcs1Lenient(signed: pkijs.SignedData, data: Uint8Array, cert: pkijs.Certificate): Promise<boolean> {
  const si = signed.signerInfos[0];
  const hashName = HASHES[si?.digestAlgorithm.algorithmId ?? ""];
  if (!si || !hashName || !RSA_SIGNATURES.has(si.signatureAlgorithm.algorithmId)) return false;
  const key = cert.subjectPublicKeyInfo.parsedKey;
  if (!(key instanceof pkijs.RSAPublicKey)) return false;

  // What the signature covers: the signed attributes (whose messageDigest must be the content's hash), or the content itself.
  const contentHash = await digest(hashName, data);
  let toBeSigned = data;
  if (si.signedAttrs) {
    const md = si.signedAttrs.attributes.find((a) => a.type === MESSAGE_DIGEST)?.values[0];
    if (!(md instanceof asn1js.OctetString) || !same(new Uint8Array(md.valueBlock.valueHexView), contentHash)) return false;
    toBeSigned = new Uint8Array(si.signedAttrs.encodedValue).slice();
    toBeSigned[0] = 0x31; // signed as a SET, stored with a [0] tag
  }

  const modulus = unsigned(new Uint8Array(key.modulus.valueBlock.valueHexView));
  const n = toBigInt(modulus);
  const e = toBigInt(new Uint8Array(key.publicExponent.valueBlock.valueHexView));
  const sig = new Uint8Array(si.signature.valueBlock.valueHexView);
  const k = modulus.length;
  if (sig.length !== k || toBigInt(sig) >= n) return false;
  const em = toBytes(modPow(toBigInt(sig), e, n), k);

  // 00 01 FF..FF (at least 8) 00 DigestInfo
  if (em[0] !== 0x00 || em[1] !== 0x01) return false;
  let i = 2;
  while (i < em.length && em[i] === 0xff) i++;
  if (i - 2 < 8 || em[i] !== 0x00) return false;
  const info = parseDigestInfo(em.subarray(i + 1));
  if (!info || info.oid !== si.digestAlgorithm.algorithmId) return false;
  return same(info.hash, await digest(hashName, toBeSigned));
}
