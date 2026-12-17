/**
 * # Generated applications - Test helper
 *
 * **What it is:** makes complete and defective scholarship applications on the
 * current forms, for invented people, so the self-check page and the import can
 * be tested without real applications (ADR 0014). It fills in the forms built
 * from the test definitions, signs them with test certificates made on the spot,
 * and adds attachments.
 *
 * **Signatures:** each signer gets a fresh self-signed certificate with their
 * name and university login, as eduSign writes them. The signature is added at
 * the end of the file (an incremental update), with a `/ByteRange` and a
 * CMS/PKCS #7 package, so the real PKI.js check runs on it. Readers that look
 * for the signature field will not find one: only `/ByteRange` matters here.
 *
 * **Used by:** `test/adapters/generatedApplications.e2e.test.ts` and
 * `scripts/make-test-applications.ts` (which also makes the print pack).
 */
import { copyFile, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as asn1js from "asn1js";
import * as pkijs from "pkijs";
import {
  PDFCheckBox,
  PDFDocument,
  PDFRadioGroup,
  PDFTextField,
  StandardFonts,
} from "pdf-lib";
import { buildForms } from "../../src/kernel/build/buildForms";
import { createNodeBuildPorts } from "../../src/composition/node";
import type { TemplateIndex } from "../../src/kernel/model/template";

const FIX = join(import.meta.dirname, "..", "fixtures");

// ---------------------------------------------------------------- the project
/** A project folder with every form built from the test definitions. */
export interface TestProject {
  /** The project folder. */
  dir: string;
  /** Its template index. */
  index: TemplateIndex;
  /** The built form for a form id and language, as published in `blanketter/`. */
  form(id: string, lang: "sv" | "en"): Promise<Uint8Array>;
}

/** Builds every form from the test definitions into a new temporary project. */
export async function buildTestProject(): Promise<TestProject> {
  const dir = await mkdtemp(join(tmpdir(), "generated-applications-"));
  await copyFile(join(FIX, "blankettdefinitioner.xlsx"), join(dir, "blankettdefinitioner.xlsx"));
  const report = await buildForms(await createNodeBuildPorts(), dir);
  const index = JSON.parse(await readFile(join(dir, "mallar", "index.json"), "utf8")) as TemplateIndex;
  return {
    dir,
    index,
    form: async (id, lang) => {
      const built = report.built.find((b) => b.formId === id && b.lang === lang);
      if (!built) throw new Error(`no form ${id} (${lang})`);
      return new Uint8Array(await readFile(join(dir, "blanketter", built.file)));
    },
  };
}

// ---------------------------------------------------------------- filling in
/** Answers to fill in: text for text fields and radio groups, `true` to tick a box. */
export type Answers = Record<string, string | boolean>;

/** Fills in a form, keeping it fillable, as an applicant does before signing. */
export async function fillForm(pdf: Uint8Array, answers: Answers): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdf);
  const form = doc.getForm();
  for (const [name, value] of Object.entries(answers)) {
    const field = form.getField(name);
    if (field instanceof PDFTextField) field.setText(String(value));
    else if (field instanceof PDFCheckBox) (value ? field.check() : field.uncheck());
    else if (field instanceof PDFRadioGroup) field.select(String(value));
    else throw new Error(`cannot fill ${name}`);
  }
  form.updateFieldAppearances(await doc.embedFont(StandardFonts.Helvetica));
  return doc.save({ useObjectStreams: false });
}

/** A one-page PDF with the given lines of text, for attachments such as a Ladok transcript. */
export async function textPdf(lines: string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595.28, 841.89]);
  lines.forEach((line, i) => page.drawText(line, {
    x: 60,
    y: 780 - i * 20,
    size: 12,
    font,
  }));
  return doc.save({ useObjectStreams: false });
}

/** A small JPEG photo with some text on it, for an attachment sent as a picture. */
export async function photo(lines: string[]): Promise<Uint8Array> {
  const { createCanvas } = await import("@napi-rs/canvas");
  const c = createCanvas(600, 800);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#f4f1ea";
  ctx.fillRect(0, 0, 600, 800);
  ctx.fillStyle = "#222";
  ctx.font = "24px sans-serif";
  lines.forEach((line, i) => ctx.fillText(line, 40, 80 + i * 36));
  return new Uint8Array(await c.encode("jpeg", 85));
}

// ---------------------------------------------------------------- signing
/** An invented person who signs. */
export interface Signer {
  /** Name in the certificate, e.g. "Test Testsson". */
  name: string;
  /** University login in the certificate's serial-number field, e.g. "tete1234@user.uu.se". */
  login: string;
}

let engineReady = false;
/** Tells PKI.js to use Node's Web Crypto (once). */
function engine() {
  if (!engineReady) pkijs.setEngine("webcrypto", new pkijs.CryptoEngine({ name: "webcrypto", crypto: globalThis.crypto }));
  engineReady = true;
}

const keys = new Map<string, Promise<{ cert: pkijs.Certificate; key: CryptoKey }>>();
/** A self-signed test certificate for a signer (made once per signer and run). */
function certificate(signer: Signer) {
  const id = `${signer.name}|${signer.login}`;
  if (!keys.has(id)) keys.set(id, makeCertificate(signer));
  return keys.get(id)!;
}

async function makeCertificate(signer: Signer) {
  engine();
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      hash: "SHA-256",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
    },
    true,
    ["sign", "verify"],
  );
  const cert = new pkijs.Certificate();
  cert.version = 2;
  cert.serialNumber = new asn1js.Integer({ value: 1 + keys.size });
  const names = [
    new pkijs.AttributeTypeAndValue({ type: "2.5.4.3", value: new asn1js.Utf8String({ value: signer.name }) }),
    new pkijs.AttributeTypeAndValue({ type: "2.5.4.5", value: new asn1js.Utf8String({ value: signer.login }) }),
  ];
  cert.subject.typesAndValues.push(...names);
  cert.issuer.typesAndValues.push(...names);
  cert.notBefore.value = new Date(Date.UTC(2026, 0, 1));
  cert.notAfter.value = new Date(Date.UTC(2036, 0, 1));
  await cert.subjectPublicKeyInfo.importKey(pair.publicKey);
  await cert.sign(pair.privateKey, "SHA-256");
  return { cert, key: pair.privateKey };
}

/** A detached CMS/PKCS #7 signature over the data, as eduSign makes them. */
async function cms(data: Uint8Array, signer: Signer): Promise<Uint8Array> {
  const { cert, key } = await certificate(signer);
  const digest = await crypto.subtle.digest("SHA-256", data.slice());
  const signed = new pkijs.SignedData({
    version: 1,
    encapContentInfo: new pkijs.EncapsulatedContentInfo({ eContentType: "1.2.840.113549.1.7.1" }),
    signerInfos: [
      new pkijs.SignerInfo({
        version: 1,
        sid: new pkijs.IssuerAndSerialNumber({ issuer: cert.issuer, serialNumber: cert.serialNumber }),
        signedAttrs: new pkijs.SignedAndUnsignedAttributes({
          type: 0,
          attributes: [
            new pkijs.Attribute({ type: "1.2.840.113549.1.9.3", values: [new asn1js.ObjectIdentifier({ value: "1.2.840.113549.1.7.1" })] }),
            new pkijs.Attribute({ type: "1.2.840.113549.1.9.5", values: [new asn1js.UTCTime({ valueDate: new Date(Date.UTC(2026, 11, 1, 12)) })] }),
            new pkijs.Attribute({ type: "1.2.840.113549.1.9.4", values: [new asn1js.OctetString({ valueHex: digest })] }),
          ],
        }),
      }),
    ],
    certificates: [cert],
  });
  await signed.sign(key, 0, "SHA-256", data.slice().buffer as ArrayBuffer);
  const info = new pkijs.ContentInfo({ contentType: "1.2.840.113549.1.7.2", content: signed.toSchema(true) });
  return new Uint8Array(info.toSchema().toBER(false));
}

/** The file as text, one character per byte. */
function latin1(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return s;
}

/** Text to bytes, one byte per character. */
function bytesOf(s: string): Uint8Array {
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/** The last match of a pattern in the text. */
function last(text: string, re: RegExp): string {
  const all = [...text.matchAll(new RegExp(re, "g"))];
  if (!all.length) throw new Error(`not found in PDF: ${re}`);
  return all[all.length - 1][1];
}

const HOLE = 16384;

/**
 * Signs a PDF: adds a signature at the end of the file that covers everything
 * before it, as each signer in eduSign does in turn.
 */
export async function sign(pdf: Uint8Array, signer: Signer): Promise<Uint8Array> {
  const text = latin1(pdf);
  const prev = last(text, /startxref\s+(\d+)/);
  const root = last(text, /\/Root\s+(\d+\s+\d+\s+R)/);
  const n = Number(last(text, /\/Size\s+(\d+)/));
  const objStart = pdf.length + 1;
  const pad = "0000000000";
  const head = `\n${n} 0 obj\n<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached /ByteRange [0 ${pad} ${pad} ${pad}] /Contents <`;
  const holeStart = pdf.length + head.length - 1;
  const body = head + "0".repeat(HOLE) + "> >>\nendobj\n";
  const holeEnd = holeStart + 1 + HOLE + 1;
  const xrefAt = pdf.length + body.length;
  const tail = `xref\n0 1\n0000000000 65535 f \n${n} 1\n${String(objStart).padStart(10, "0")} 00000 n \n`
    + `trailer\n<< /Size ${n + 1} /Root ${root} /Prev ${prev} >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  const out = new Uint8Array(pdf.length + body.length + tail.length);
  out.set(pdf, 0);
  out.set(bytesOf(body + tail), pdf.length);
  const range = [
    0,
    holeStart,
    holeEnd,
    out.length - holeEnd,
  ].map((v) => String(v).padStart(10, "0"));
  const rangeText = `[0 ${range[1]} ${range[2]} ${range[3]}]`;
  const at = pdf.length + head.indexOf("[0 ");
  out.set(bytesOf(rangeText.padEnd(`[0 ${pad} ${pad} ${pad}]`.length, " ")), at);
  const data = new Uint8Array(holeStart + (out.length - holeEnd));
  data.set(out.subarray(0, holeStart), 0);
  data.set(out.subarray(holeEnd), holeStart);
  const hex = [...(await cms(data, signer))].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hex.length > HOLE) throw new Error("signature too large for its hole");
  out.set(bytesOf(hex), holeStart + 1);
  return out;
}
