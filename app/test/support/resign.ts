/**
 * # Re-signed sample - Test helpers
 *
 * **What it is:** makes a signed PDF whose RSA signature is written the way
 * eduSign writes it: the hash function's name in the `DigestInfo` without its
 * `NULL` parameter (issue #93). It takes a signed sample, keeps its signed bytes
 * and signed attributes, gives the signer certificate a new test key, and signs
 * the attributes again with that key, by hand. The certificate's own signature is
 * no longer valid, which does not matter: trust is not checked.
 */
import {
  constants,
  createHash,
  generateKeyPairSync,
  privateEncrypt,
} from "node:crypto";
import * as asn1js from "asn1js";
import * as pkijs from "pkijs";
import { findSignatures } from "../../src/adapters/pkijs/PkijsSignatureInspector";

/** A fresh 2048-bit test key, made once. */
const KEY = generateKeyPairSync("rsa", { modulusLength: 2048 });

/** The DER bytes of a `DigestInfo` for SHA-256, with or without the `NULL` parameter. */
function digestInfo(hash: Uint8Array, withNull: boolean): Uint8Array {
  const alg = new asn1js.Sequence({
    value: [
      new asn1js.ObjectIdentifier({ value: "2.16.840.1.101.3.4.2.1" }),
      ...(withNull ? [new asn1js.Null()] : []),
    ],
  });
  return new Uint8Array(new asn1js.Sequence({ value: [alg, new asn1js.OctetString({ valueHex: hash.slice().buffer })] }).toBER());
}

/**
 * Re-signs the only signature of a signed PDF with a test key.
 * @param pdf - A PDF with exactly one SHA-256 RSA signature with signed attributes.
 * @param withNull - Write the `DigestInfo` with the `NULL` parameter (as Web Crypto expects) or without (as eduSign does).
 * @param hashOf - What to sign; changing it simulates a wrong signature.
 * @returns A copy of the PDF with the new signature in the same hole.
 */
export function resign(pdf: Uint8Array, withNull: boolean, hashOf: (attrs: Uint8Array) => Uint8Array = sha256): Uint8Array {
  const [sig] = findSignatures(pdf);
  const asn = asn1js.fromBER(sig.contents.slice().buffer);
  const content = new pkijs.ContentInfo({ schema: asn.result });
  const signed = new pkijs.SignedData({ schema: content.content });
  const si = signed.signerInfos[0];

  // Give the signer's certificate the test key.
  const sid = si.sid as pkijs.IssuerAndSerialNumber;
  const cert = signed.certificates!.find((c) => c instanceof pkijs.Certificate && c.serialNumber.isEqual(sid.serialNumber)) as pkijs.Certificate;
  const spki = KEY.publicKey.export({ type: "spki", format: "der" });
  cert.subjectPublicKeyInfo = new pkijs.PublicKeyInfo({ schema: asn1js.fromBER(new Uint8Array(spki).buffer).result });
  cert.tbsView = new Uint8Array(cert.encodeTBS().toBER()); // PKI.js would otherwise write the certificate's original bytes

  // Sign the signed attributes by hand: 00 01 FF..FF 00 DigestInfo, raised to the private exponent.
  const attrs = new Uint8Array(si.signedAttrs!.encodedValue).slice();
  attrs[0] = 0x31;
  const t = digestInfo(hashOf(attrs), withNull);
  const em = new Uint8Array(256).fill(0xff);
  em[0] = 0x00;
  em[1] = 0x01;
  em[256 - t.length - 1] = 0x00;
  em.set(t, 256 - t.length);
  const value = privateEncrypt({ key: KEY.privateKey, padding: constants.RSA_NO_PADDING }, em);
  si.signature = new asn1js.OctetString({ valueHex: new Uint8Array(value).buffer });
  si.signatureAlgorithm = new pkijs.AlgorithmIdentifier({ algorithmId: "1.2.840.113549.1.1.11" });

  // Put the new package in the old hole, padded with zeros.
  const der = new Uint8Array(new pkijs.ContentInfo({ contentType: content.contentType, content: signed.toSchema(true) }).toSchema().toBER());
  const [a, b, c] = sig.range;
  const hole = c - (a + b) - 2;
  const hex = Buffer.from(der).toString("hex").toUpperCase();
  if (hex.length > hole) throw new Error("new signature does not fit the hole");
  const out = pdf.slice();
  out.set(Buffer.from(hex.padEnd(hole, "0"), "latin1"), a + b + 1);
  return out;
}

/** SHA-256 of some bytes. */
function sha256(bytes: Uint8Array): Uint8Array {
  return new Uint8Array(createHash("sha256").update(bytes).digest());
}
