/**
 * # PkijsSignatureInspector - Adapter for the `SignatureInspector` port
 *
 * **Libraries:** `pkijs` and `asn1js` (BSD-3-Clause), on top of the Web Crypto
 * API built into the app and Node.
 *
 * **What it does:** finds every digital signature in a PDF and reports facts
 * about it: who signed, when, and whether the signed bytes are untouched.
 *
 * **How a PDF signature works, briefly:** a signed PDF contains a hole for the
 * signature. A list called `/ByteRange` says which bytes of the file were signed:
 * everything except the hole. The hole holds a CMS/PKCS #7 package with the
 * signer's certificate and an encrypted fingerprint of the signed bytes. When
 * several people sign, each signature is added at the end of the file and covers
 * everything before it.
 *
 * **Steps:**
 * 1. find every `/ByteRange` and the signature package in its hole
 * 2. fingerprint the signed bytes and let PKI.js check the package against them;
 *    if Web Crypto refuses an RSA signature, check it once more by hand
 *    (`rsaDigestInfo.ts`), because eduSign writes a form Web Crypto does not accept
 * 3. read the signer's name, login (serial-number field) and signing time
 * 4. note which signatures are followed by changes that a later signature covers
 *
 * **Limits:**
 * - Changes added after a signature are accepted when a later, intact signature
 *   covers the whole file. *What* was changed is not analysed (for example,
 *   whether only form filling and signing happened).
 * - Whether a certificate is trusted is not checked. Instead the kernel
 *   compares each signer's name with the names on the form
 *   (`kernel/import/checks.ts`).
 *
 * **What you will find here:** {@link PkijsSignatureInspector} and the helper
 * {@link findSignatures}.
 *
 * @packageDocumentation
 */
import * as asn1js from "asn1js";
import * as pkijs from "pkijs";
import type { SignatureFacts, SignatureInspector } from "../../kernel/ports";
import { verifyRsaPkcs1Lenient } from "./rsaDigestInfo";


/** Identifiers of the certificate fields and signature attributes that are read. */
const OID = {
  cn: "2.5.4.3",
  givenName: "2.5.4.42",
  surname: "2.5.4.4",
  org: "2.5.4.10",
  serial: "2.5.4.5",
  signingTime: "1.2.840.113549.1.9.5",
};

/** A signature found in the file: its byte range and the package from its hole. */
interface FoundSignature {
  range: [number, number, number, number];
  contents: Uint8Array;
}

let engineReady = false;
/** Tells PKI.js to use the platform's Web Crypto (once). */
function ensureEngine() {
  if (engineReady) return;
  pkijs.setEngine("webcrypto", new pkijs.CryptoEngine({ name: "webcrypto", crypto: globalThis.crypto }));
  engineReady = true;
}

/** The file as text, one character per byte, for searching. */
function latin1(bytes: Uint8Array): string {
  let s = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return s;
}

/** Hexadecimal text to bytes. */
function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  const out = new Uint8Array(clean.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
  return out;
}

/**
 * Finds every signature's byte range and package, earliest revision first.
 * @param bytes - The PDF file.
 */
export function findSignatures(bytes: Uint8Array): FoundSignature[] {
  const text = latin1(bytes);
  const re = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;
  const seen = new Set<string>();
  const out: FoundSignature[] = [];
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const range = [
      Number(m[1]),
      Number(m[2]),
      Number(m[3]),
      Number(m[4]),
    ] as FoundSignature["range"];
    const k = range.join(",");
    if (seen.has(k)) continue;
    seen.add(k);
    const gap = text.slice(range[0] + range[1], range[2]).trim();
    if (!gap.startsWith("<") || !gap.endsWith(">")) continue;
    out.push({ range, contents: hexToBytes(gap.slice(1, -1)) });
  }
  return out.sort((a, b) => a.range[1] - b.range[1]);
}

/** One field of the certificate's subject (who it was issued to), or `""`. */
function attr(cert: pkijs.Certificate, oid: string): string {
  const tv = cert.subject.typesAndValues.find((t) => t.type === oid);
  const v = tv?.value?.valueBlock?.value;
  return typeof v === "string" ? v : "";
}

/** Common name, else first + last name, else organisation. */
function signerName(cert: pkijs.Certificate): string {
  return attr(cert, OID.cn) || [attr(cert, OID.givenName), attr(cert, OID.surname)].filter(Boolean).join(" ") || attr(cert, OID.org);
}

/** A standalone copy of the bytes, as the crypto functions require. */
function toArrayBuffer(u: Uint8Array): ArrayBuffer {
  return u.slice().buffer as ArrayBuffer;
}

/** Checks PDF signatures with PKI.js. */
export class PkijsSignatureInspector implements SignatureInspector {
  async inspect(bytes: Uint8Array): Promise<SignatureFacts[]> {
    ensureEngine();
    const found = findSignatures(bytes);
    const facts: (SignatureFacts & { range: FoundSignature["range"] })[] = [];
    for (const sig of found) {
      const [
        a,
        b,
        c,
        d,
      ] = sig.range;
      const coversWholeFile = c + d === bytes.length || latin1(bytes.subarray(c + d)).trim() === "";
      try {
        const asn = asn1js.fromBER(toArrayBuffer(sig.contents));
        if (asn.offset === -1) throw new Error("ASN1Error");
        const content = new pkijs.ContentInfo({ schema: asn.result });
        const signed = new pkijs.SignedData({ schema: content.content });
        const data = new Uint8Array(b + d);
        data.set(bytes.subarray(a, a + b), 0);
        data.set(bytes.subarray(c, c + d), b);

        let intact = false;
        let cert: pkijs.Certificate | null = null;
        try {
          const res = await signed.verify({
            signer: 0,
            data: toArrayBuffer(data),
            checkChain: false,
            extendedMode: true,
          });
          intact = !!res.signatureVerified;
          cert = res.signerCertificate ?? null;
        } catch (e) {
          if (e instanceof pkijs.SignedDataVerifyError) {
            intact = false;
            cert = e.signerCertificate ?? null;
          } else throw e;
        }
        cert ??= (signed.certificates?.find((x) => x instanceof pkijs.Certificate) as pkijs.Certificate | undefined) ?? null;
        // Web Crypto rejects a correct RSA signature whose DigestInfo leaves out the NULL parameter, as eduSign's do (#93).
        if (!intact && cert) intact = await verifyRsaPkcs1Lenient(signed, data, cert);

        let signingTime: Date | null = null;
        const st = signed.signerInfos[0]?.signedAttrs?.attributes.find((x) => x.type === OID.signingTime);
        const tv = st?.values?.[0] as { toDate?: () => Date } | undefined;
        if (tv?.toDate) signingTime = tv.toDate();

        facts.push({
          range: sig.range,
          signerName: cert ? signerName(cert) : "",
          signerId: cert ? attr(cert, OID.serial) : "",
          signingTime,
          intact,
          coversWholeFile,
          laterRevisionsSigned: false,
        });
      } catch (e) {
        facts.push({
          range: sig.range,
          signerName: "",
          signerId: "",
          signingTime: null,
          intact: false,
          coversWholeFile,
          laterRevisionsSigned: false,
          error: (e as Error).name || "Error",
        });
      }
    }
    // A signature whose later revisions are covered by a later intact whole-file signature.
    for (const f of facts) {
      const end = f.range[2] + f.range[3];
      f.laterRevisionsSigned = facts.some(
        (g) => g !== f && !g.error && g.intact && g.coversWholeFile && g.range[0] === 0 && g.range[1] >= end,
      );
    }
    return facts.map(({ range: _range, ...rest }) => rest);
  }
}
