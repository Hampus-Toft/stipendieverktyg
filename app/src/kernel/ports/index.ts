/**
 * # Ports - index
 *
 * **What it is:** the list of every port, and the bundles of ports that each
 * use case needs.
 *
 * **What a port is:** an interface (a written promise of what a component can
 * do) that the core of the program relies on *instead of* relying on a
 * specific library. A third-party library is only ever used through an
 * *adapter*: a small class in `src/adapters` that keeps the promise using that
 * library. If a library breaks, is abandoned, or changes its licence, only its
 * adapter has to be rewritten. Each port's contract test
 * (`test/contracts/contracts.ts`) then proves the new adapter is a drop-in
 * replacement.
 *
 * **What you will find here:** re-exports of every port type, plus
 * {@link BuildPorts}, {@link ScanPorts}, {@link InspectPorts}, {@link ImportPorts} and {@link AllPorts}.
 * Which adapter fills which port is decided in `src/composition`.
 *
 * @packageDocumentation
 */
import type { Catalogs } from "../i18n/messages";
export type { FileSystem, DirEntry } from "./FileSystem";
export type { TextMetrics } from "./TextMetrics";
export type { PdfFormRenderer } from "./PdfFormRenderer";
export type { PdfFormFieldReader, LiveFieldValue, LiveFieldType } from "./PdfFormFieldReader";
export type { PdfTextInspector, PdfTextDocument, TextRun } from "./PdfTextInspector";
export type { PdfPageRasterizer, RasterDocument, GrayImage } from "./PdfPageRasterizer";
export type { SignatureInspector, SignatureFacts } from "./SignatureInspector";
export type {
  ReviewWorkbookStore,
  ReviewWorkbook,
  ReviewSheet,
  SheetSetup,
  CellStyle,
  CellFill,
} from "./ReviewWorkbookStore";
export type { MarkerEncoder } from "./MarkerEncoder";
export type { ScanRectifier, DetectedMarker, PointPair } from "./ScanRectifier";
export type { QrCodeReader } from "./QrCodeReader";
export type { ImageDecoder } from "./ImageDecoder";
export type { SelfCheckPageSource, PageFile } from "./SelfCheckPageSource";
export type { Hasher } from "./Hasher";
export type { Clock } from "./Clock";
export type { Reporter } from "./Reporter";

import type { FileSystem } from "./FileSystem";
import type { TextMetrics } from "./TextMetrics";
import type { PdfFormRenderer } from "./PdfFormRenderer";
import type { PdfFormFieldReader } from "./PdfFormFieldReader";
import type { PdfTextInspector } from "./PdfTextInspector";
import type { PdfPageRasterizer } from "./PdfPageRasterizer";
import type { SignatureInspector } from "./SignatureInspector";
import type { ReviewWorkbookStore } from "./ReviewWorkbookStore";
import type { MarkerEncoder } from "./MarkerEncoder";
import type { ScanRectifier } from "./ScanRectifier";
import type { QrCodeReader } from "./QrCodeReader";
import type { ImageDecoder } from "./ImageDecoder";
import type { Hasher } from "./Hasher";
import type { Clock } from "./Clock";
import type { SelfCheckPageSource } from "./SelfCheckPageSource";

/** Everything the "build forms" use case (`kernel/build/buildForms.ts`) needs. */
export interface BuildPorts {
  /** Reads `blanketter.json`, writes PDFs and the template index. */
  fs: FileSystem;
  /** Measures text for the layout. */
  metrics: TextMetrics;
  /** Draws the finished layout as a fillable PDF. */
  renderer: PdfFormRenderer;
  /** Makes form version codes. */
  hasher: Hasher;
  /** Timestamps each build. */
  clock: Clock;
  /** Makes the corner markers and QR codes for paper copies. */
  markers: MarkerEncoder;
  /**
   * The applicant self-check page to publish next to the forms (ADR 0011).
   * Optional: without it (unit tests), no page is written. When it is given but
   * has no page, the build says so.
   */
  selfCheckPage?: SelfCheckPageSource;
}

/** What is needed to read paper copies (scans and photos). */
export interface ScanPorts {
  /** Finds corner markers and straightens pictures. */
  rectifier: ScanRectifier;
  /** Reads the QR code that identifies the form. */
  qr: QrCodeReader;
  /** Opens picture files. */
  images: ImageDecoder;
}

/**
 * Everything needed to look at one submitted file (`kernel/import/inspectFile.ts`):
 * shared by the import and the applicant self-check page.
 */
export interface InspectPorts {
  /** Reads the submitted files. */
  fs: FileSystem;
  /** Reads answers from forms that are still fillable. */
  fieldReader: PdfFormFieldReader;
  /** Reads text (to recognise files, and answers of flattened forms). */
  textInspector: PdfTextInspector;
  /** Draws pages as pictures (to see ticks in flattened forms and image-only PDFs). */
  rasterizer: PdfPageRasterizer;
  /** Checks digital signatures. */
  signatures: SignatureInspector;
  /** Paper copies. Optional: without it, scans and photos are only listed for manual review. */
  scans?: ScanPorts;
}

/** Everything the "import applications" use case (`kernel/import/importTerm.ts`) needs. */
export interface ImportPorts extends InspectPorts {
  /** Lists applicant folders, reads their files, saves the review workbook. */
  fs: FileSystem;
  /** Opens and saves the review workbook. */
  workbooks: ReviewWorkbookStore;
  /**
   * The translation catalogs, for writing the review workbook in its language.
   * Not an adapter: plain data that the composition root loads from `src/locales`.
   */
  texts: Catalogs;
}

/** Every port; what the desktop app and the command line wire up. */
export type AllPorts = BuildPorts & ImportPorts;
