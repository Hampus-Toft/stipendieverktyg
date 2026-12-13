/**
 * # Desktop app wiring - Composition root
 *
 * **What it is:** the one place that decides which adapter fills which port
 * inside the desktop app.
 *
 * **Why it exists:** the core of the program only knows ports (interfaces). Some
 * place must still say "for PDFs, use pdf-lib; for signatures, use PKI.js; ...".
 * Keeping that in one file means **replacing a library is a one-line change
 * here**, plus the new adapter. Nothing else imports adapters (the architecture
 * test enforces this).
 *
 * **Good to know:** files the app needs at run time (the pdf.js worker, zxing's
 * WebAssembly) are imported with `?url`, which makes the bundler copy them into
 * the app so it works offline.
 *
 * **What you will find here:** {@link createTauriPorts}. Its twin for the command
 * line and tests is `node.ts`.
 *
 * @packageDocumentation
 */
import * as pdfjs from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import zxingWasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";
import { CATALOGS } from "../locales/catalogs";
import type { AllPorts } from "../kernel/ports";
import { TauriFileSystem } from "../adapters/tauri/TauriFileSystem";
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
import { OpenCvScanRectifier, loadOpenCvFromPackage } from "../adapters/opencv/OpenCvScanRectifier";
import { ZxingQrReader } from "../adapters/zxing/ZxingQrReader";
import { BrowserImageDecoder, createBrowserCanvas } from "../adapters/browser/BrowserImageDecoder";

/** Every port, filled with the adapters used in the desktop app. */
export function createTauriPorts(): AllPorts {
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  const getDocument = pdfjs.getDocument as unknown as GetDocument;
  return {
    fs: new TauriFileSystem(),
    spreadsheet: new ReadExcelFileSpreadsheetReader(),
    metrics: new StandardFontMetrics(),
    renderer: new PdfLibFormRenderer(),
    hasher: new WebCryptoHasher(),
    clock: new SystemClock(),
    markers: new ArucoQrMarkerEncoder(),
    fieldReader: new PdfLibFieldReader(),
    textInspector: new PdfJsTextInspector(getDocument),
    rasterizer: new PdfJsRasterizer(getDocument, createBrowserCanvas as unknown as CreateCanvas),
    signatures: new PkijsSignatureInspector(),
    workbooks: new ExcelJsReviewWorkbookStore(),
    texts: CATALOGS,
    scans: {
      rectifier: new OpenCvScanRectifier(loadOpenCvFromPackage),
      qr: new ZxingQrReader({ wasmUrl: zxingWasmUrl }),
      images: new BrowserImageDecoder(),
    },
  };
}
