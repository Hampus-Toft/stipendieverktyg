/**
 * # Port contracts for the current adapters - Test
 *
 * **What it checks:** every adapter in use passes its port's contract
 * (see `test/contracts/contracts.ts`).
 *
 * **To evaluate a replacement library:** add one line here with the new adapter.
 */
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import type { GrayImage } from "../../src/kernel/ports";
import { createNodeImportPorts, loadNodeFormFonts } from "../../src/composition/node";
import { ReadExcelFileSpreadsheetReader } from "../../src/adapters/read-excel-file/ReadExcelFileSpreadsheetReader";
import { PdfKitFormRenderer } from "../../src/adapters/pdfkit/PdfKitFormRenderer";
import { PdfKitTextMetrics } from "../../src/adapters/pdfkit/PdfKitTextMetrics";
import { PdfLibFieldReader } from "../../src/adapters/pdf-lib/PdfLibFieldReader";
import { PkijsSignatureInspector } from "../../src/adapters/pkijs/PkijsSignatureInspector";
import { ExcelJsReviewWorkbookStore } from "../../src/adapters/exceljs/ExcelJsReviewWorkbookStore";
import { ArucoQrMarkerEncoder } from "../../src/adapters/aruco-qrcode/ArucoQrMarkerEncoder";
import { OpenCvScanRectifier } from "../../src/adapters/opencv/OpenCvScanRectifier";
import { loadOpenCvWithRequire } from "../../src/adapters/opencv/nodeLoader";
import { ZxingQrReader } from "../../src/adapters/zxing/ZxingQrReader";
import { NodeImageDecoder } from "../../src/adapters/node/NodeImageDecoder";
import {
  imageDecoderContract,
  pdfFormFieldReaderContract,
  pdfFormRendererContract,
  pdfPageRasterizerContract,
  pdfTextInspectorContract,
  qrContract,
  reviewWorkbookStoreContract,
  scanRectifierContract,
  signatureInspectorContract,
  spreadsheetReaderContract,
  textMetricsContract,
} from "../contracts/contracts";

const node = await createNodeImportPorts();
const fonts = await loadNodeFormFonts();
const encoder = new ArucoQrMarkerEncoder();
const require = createRequire(import.meta.url);
const zxingWasm = await readFile(require.resolve("zxing-wasm/reader/zxing_reader.wasm"));

async function encodePng(img: GrayImage): Promise<Uint8Array> {
  const { createCanvas } = await import("@napi-rs/canvas");
  const c = createCanvas(img.width, img.height);
  const ctx = c.getContext("2d");
  const d = ctx.createImageData(img.width, img.height);
  img.pixels.forEach((v, i) => d.data.set([
    v,
    v,
    v,
    255,
  ], i * 4));
  ctx.putImageData(d, 0, 0);
  return new Uint8Array(await c.encode("png"));
}

textMetricsContract("pdfkit", () => new PdfKitTextMetrics(fonts), { renderer: new PdfKitFormRenderer(fonts), text: node.textInspector });
spreadsheetReaderContract("read-excel-file", () => new ReadExcelFileSpreadsheetReader());
pdfFormRendererContract("pdfkit", () => new PdfKitFormRenderer(fonts), { fields: new PdfLibFieldReader(), text: node.textInspector });
pdfFormFieldReaderContract("pdf-lib", () => new PdfLibFieldReader());
pdfTextInspectorContract("pdf.js", () => node.textInspector);
pdfPageRasterizerContract("pdf.js + @napi-rs/canvas", () => node.rasterizer, new PdfKitFormRenderer(fonts));
signatureInspectorContract("PKI.js", () => new PkijsSignatureInspector());
reviewWorkbookStoreContract("ExcelJS", () => new ExcelJsReviewWorkbookStore());
qrContract("zxing-wasm", () => new ZxingQrReader({ wasmBinary: zxingWasm.buffer.slice(zxingWasm.byteOffset, zxingWasm.byteOffset + zxingWasm.byteLength) as ArrayBuffer }), encoder);
scanRectifierContract("OpenCV.js", () => new OpenCvScanRectifier(loadOpenCvWithRequire), encoder);
imageDecoderContract("@napi-rs/canvas", () => new NodeImageDecoder(), encodePng);
