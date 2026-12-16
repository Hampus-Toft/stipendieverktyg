/**
 * # Self-check page wiring - Composition root
 *
 * **What it is:** the one place that decides which adapter fills which port on
 * the applicant self-check page (ADR 0011), a plain web page without Tauri or
 * Node.
 *
 * **Why it differs from the app's wiring (`tauri.ts`):** the page only reads the
 * files the applicant drops, so it has a read-only file system over those files
 * and only the ports needed to look at one file (`InspectPorts`). It leaves out
 * OpenCV and zxing (paper forms are not read, rule 1) and ExcelJS (no workbook),
 * which keeps the page small. `test/architecture.test.ts` checks that they stay out.
 *
 * **Good to know:** the pdf.js worker is imported with `?url`, so the bundler
 * copies it next to the page and nothing is loaded from the network (rule 2).
 *
 * **What you will find here:** {@link createSelfCheckPorts} and {@link SelfCheckPorts}.
 *
 * @packageDocumentation
 */
import * as pdfjs from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { InspectPorts } from "../kernel/ports";
import { BrowserFileListFileSystem, type DroppedFile } from "../adapters/browser/BrowserFileListFileSystem";
import { createBrowserCanvas } from "../adapters/browser/BrowserImageDecoder";
import { PdfLibFieldReader } from "../adapters/pdf-lib/PdfLibFieldReader";
import {
  PdfJsRasterizer,
  PdfJsTextInspector,
  type CreateCanvas,
  type GetDocument,
} from "../adapters/pdfjs/PdfJs";
import { PkijsSignatureInspector } from "../adapters/pkijs/PkijsSignatureInspector";

/** The ports for checking dropped files, plus the list of those files. */
export interface SelfCheckPorts extends InspectPorts {
  /** The dropped files, read-only. */
  fs: BrowserFileListFileSystem;
}

/**
 * Wires the self-check page's adapters around the files the applicant dropped.
 *
 * @param files - The dropped or picked files, e.g. `event.dataTransfer.files`.
 * @returns The ports for `checkApplication`; `fs.list()` gives the files to check.
 * @example
 * ```ts
 * const ports = createSelfCheckPorts(input.files!);
 * const report = await checkApplication(ports, index, ports.fs.list());
 * ```
 */
export function createSelfCheckPorts(files: Iterable<DroppedFile>): SelfCheckPorts {
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  const getDocument = pdfjs.getDocument as unknown as GetDocument;
  return {
    fs: new BrowserFileListFileSystem(files),
    fieldReader: new PdfLibFieldReader(),
    textInspector: new PdfJsTextInspector(getDocument),
    rasterizer: new PdfJsRasterizer(getDocument, createBrowserCanvas as unknown as CreateCanvas),
    signatures: new PkijsSignatureInspector(),
  };
}
