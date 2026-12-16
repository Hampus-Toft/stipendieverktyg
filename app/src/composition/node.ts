/**
 * # Node wiring - Composition root
 *
 * **What it is:** decides which adapter fills which port when the program runs in
 * Node: the command line (`scripts/cli.ts`) and the tests.
 *
 * **Why it differs from the app's wiring (`tauri.ts`):** Node has no web view.
 * Files go through Node's `fs`, pictures through `@napi-rs/canvas`, and pdf.js
 * and OpenCV are loaded the Node way. The core of the program is identical.
 *
 * **What you will find here:** {@link createNodeBuildPorts},
 * {@link createNodeImportPorts}, {@link createNodePorts} and
 * {@link loadNodeFormFonts}.
 *
 * @packageDocumentation
 */
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { CATALOGS } from "../locales/catalogs";
import type { AllPorts, BuildPorts, ImportPorts } from "../kernel/ports";
import { NodeFileSystem } from "../adapters/node/NodeFileSystem";
import { NodeImageDecoder } from "../adapters/node/NodeImageDecoder";
import { ReadExcelFileSpreadsheetReader } from "../adapters/read-excel-file/ReadExcelFileSpreadsheetReader";
import { StandardFontMetrics } from "../adapters/standard-fonts/StandardFontMetrics";
import { PdfLibFormRenderer } from "../adapters/pdf-lib/PdfLibFormRenderer";
import { PdfLibFieldReader } from "../adapters/pdf-lib/PdfLibFieldReader";
import {
  PdfJsRasterizer,
  PdfJsTextInspector,
  type CreateCanvas,
  type GetDocument,
} from "../adapters/pdfjs/PdfJs";
import { PkijsSignatureInspector } from "../adapters/pkijs/PkijsSignatureInspector";
import { ExcelJsReviewWorkbookStore } from "../adapters/exceljs/ExcelJsReviewWorkbookStore";
import { WebCryptoHasher } from "../adapters/webcrypto/WebCryptoHasher";
import { SystemClock } from "../adapters/system/SystemClock";
import { ArucoQrMarkerEncoder } from "../adapters/aruco-qrcode/ArucoQrMarkerEncoder";
import { OpenCvScanRectifier } from "../adapters/opencv/OpenCvScanRectifier";
import { loadOpenCvWithRequire } from "../adapters/opencv/nodeLoader";
import { ZxingQrReader } from "../adapters/zxing/ZxingQrReader";
import { FORM_FONT_FILES, type FormFontFiles } from "../adapters/shared/formFonts";

/** The ports for building forms. Quick to create (no large libraries are loaded). */
export function createNodeBuildPorts(): BuildPorts {
  return {
    fs: new NodeFileSystem(),
    spreadsheet: new ReadExcelFileSpreadsheetReader(),
    metrics: new StandardFontMetrics(),
    renderer: new PdfLibFormRenderer(),
    hasher: new WebCryptoHasher(),
    clock: new SystemClock(),
    markers: new ArucoQrMarkerEncoder(),
  };
}

/** The ports for importing applications. Loads pdf.js and zxing; OpenCV is loaded on first use. */
export async function createNodeImportPorts(): Promise<ImportPorts> {
  const require = createRequire(import.meta.url);
  const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as unknown as { getDocument: GetDocument };
  const pdfjsParams = {
    standardFontDataUrl: join(dirname(require.resolve("pdfjs-dist/package.json")), "standard_fonts") + "/",
    verbosity: 0,
  };
  const { createCanvas } = await import("@napi-rs/canvas");
  const wasm = await readFile(require.resolve("zxing-wasm/reader/zxing_reader.wasm"));
  return {
    fs: new NodeFileSystem(),
    fieldReader: new PdfLibFieldReader(),
    textInspector: new PdfJsTextInspector(pdfjs.getDocument, pdfjsParams),
    rasterizer: new PdfJsRasterizer(pdfjs.getDocument, createCanvas as unknown as CreateCanvas, pdfjsParams),
    signatures: new PkijsSignatureInspector(),
    workbooks: new ExcelJsReviewWorkbookStore(),
    texts: CATALOGS,
    scans: {
      rectifier: new OpenCvScanRectifier(loadOpenCvWithRequire),
      qr: new ZxingQrReader({ wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer }),
      images: new NodeImageDecoder(),
    },
  };
}

/** Every port. */
export async function createNodePorts(): Promise<AllPorts> {
  return { ...createNodeBuildPorts(), ...(await createNodeImportPorts()) };
}

/**
 * Reads the font files the forms are drawn with (Noto Sans) from `node_modules`.
 * @returns One TrueType file per style, for the text measurer and the PDF drawer.
 * @remarks Not used yet: the PDFKit renderer that draws with them comes in #98.
 */
export async function loadNodeFormFonts(): Promise<FormFontFiles> {
  const require = createRequire(import.meta.url);
  const read = async (path: string) => new Uint8Array(await readFile(require.resolve(path)));
  return {
    regular: await read(FORM_FONT_FILES.regular),
    bold: await read(FORM_FONT_FILES.bold),
    italic: await read(FORM_FONT_FILES.italic),
  };
}
