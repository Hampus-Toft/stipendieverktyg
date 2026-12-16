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
 * WebAssembly, the form fonts) are imported with `?url`, which makes the bundler
 * copy them into the app so it works offline.
 *
 * **What you will find here:** {@link createTauriPorts} and
 * {@link loadTauriFormFonts}. Its twin for the command line and tests is `node.ts`.
 *
 * @packageDocumentation
 */
import * as pdfjs from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import zxingWasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";
// Same files as FORM_FONT_FILES in adapters/shared/formFonts.ts (Vite needs literal paths).
import fontRegularUrl from "@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf?url";
import fontBoldUrl from "@expo-google-fonts/noto-sans/700Bold/NotoSans_700Bold.ttf?url";
import fontItalicUrl from "@expo-google-fonts/noto-sans/400Regular_Italic/NotoSans_400Regular_Italic.ttf?url";
import { CATALOGS } from "../locales/catalogs";
import type { AllPorts } from "../kernel/ports";
import { TauriFileSystem } from "../adapters/tauri/TauriFileSystem";
import { PdfKitTextMetrics } from "../adapters/pdfkit/PdfKitTextMetrics";
import { PdfKitFormRenderer } from "../adapters/pdfkit/PdfKitFormRenderer";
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
import { FetchedSelfCheckPage } from "../adapters/browser/FetchedSelfCheckPage";
import type { FormFontFiles } from "../adapters/shared/formFonts";

/**
 * The applicant self-check page, bundled from `dist-selfcheck/` (built first by
 * `npm run build`): each file's path inside the page's folder and its address in the app.
 */
const SELF_CHECK_PAGE: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>("../../dist-selfcheck/**/*", { query: "?url", import: "default", eager: true }))
    .map(([path, url]) => [path.replace("../../dist-selfcheck/", ""), url]),
);

/** Every port, filled with the adapters used in the desktop app. */
export async function createTauriPorts(): Promise<AllPorts> {
  const fonts = await loadTauriFormFonts();
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  const getDocument = pdfjs.getDocument as unknown as GetDocument;
  return {
    fs: new TauriFileSystem(),
    metrics: new PdfKitTextMetrics(fonts),
    renderer: new PdfKitFormRenderer(fonts),
    hasher: new WebCryptoHasher(),
    clock: new SystemClock(),
    markers: new ArucoQrMarkerEncoder(),
    selfCheckPage: new FetchedSelfCheckPage(SELF_CHECK_PAGE),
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

/**
 * Loads the font files the forms are drawn with (Noto Sans) from the app's own bundle, so no network is needed.
 * @returns One TrueType file per style, for the text measurer and the PDF drawer.
 * @throws If a bundled file cannot be read (a broken installation).
 */
export async function loadTauriFormFonts(): Promise<FormFontFiles> {
  const read = async (url: string) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Cannot load the bundled font ${url} (${response.status})`);
    return new Uint8Array(await response.arrayBuffer());
  };
  return {
    regular: await read(fontRegularUrl),
    bold: await read(fontBoldUrl),
    italic: await read(fontItalicUrl),
  };
}
