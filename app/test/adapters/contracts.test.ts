/**
 * # Port contracts for the current adapters - Test
 *
 * **What it checks:** every adapter in use passes its port's contract
 * (see `test/contracts/contracts.ts`).
 *
 * **To evaluate a replacement library:** add one line here with the new adapter.
 */
import { createRequire } from "node:module";
import {
  mkdir,
  mkdtemp,
  readFile,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { GrayImage } from "../../src/kernel/ports";
import { createNodeImportPorts, loadNodeFormFonts } from "../../src/composition/node";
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
import { NodeFileSystem } from "../../src/adapters/node/NodeFileSystem";
import { NodeSelfCheckPage } from "../../src/adapters/node/NodeSelfCheckPage";
import { FetchedSelfCheckPage } from "../../src/adapters/browser/FetchedSelfCheckPage";
import { BrowserFileListFileSystem, ROOT } from "../../src/adapters/browser/BrowserFileListFileSystem";
import {
  fileSystemReadContract,
  imageDecoderContract,
  pdfFormFieldReaderContract,
  pdfFormRendererContract,
  pdfPageRasterizerContract,
  pdfTextInspectorContract,
  qrContract,
  reviewWorkbookStoreContract,
  scanRectifierContract,
  selfCheckPageSourceContract,
  signatureInspectorContract,
  textMetricsContract,
} from "../contracts/contracts";

const node = await createNodeImportPorts();
const fonts = await loadNodeFormFonts();
const encoder = new ArucoQrMarkerEncoder();
const require = createRequire(import.meta.url);
const zxingWasm = await readFile(require.resolve("zxing-wasm/reader/zxing_reader.wasm"));

/** A temporary folder holding the seed files, read with Node's `fs`. */
async function nodeFolder(files: Record<string, Uint8Array>) {
  const root = await mkdtemp(join(tmpdir(), "fs-contract-"));
  for (const [rel, bytes] of Object.entries(files)) {
    await mkdir(dirname(join(root, rel)), { recursive: true });
    await writeFile(join(root, rel), bytes);
  }
  return { fs: new NodeFileSystem(), root };
}

/** The seed files as a browser would hand over a dropped folder. */
async function droppedFiles(files: Record<string, Uint8Array>) {
  const list = Object.entries(files).map(([rel, bytes]) => {
    const file = new File([bytes.slice()], rel.split("/").pop()!);
    return Object.assign(file, { webkitRelativePath: rel });
  });
  return { fs: new BrowserFileListFileSystem(list), root: ROOT };
}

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
pdfFormRendererContract("pdfkit", () => new PdfKitFormRenderer(fonts), { fields: new PdfLibFieldReader(), text: node.textInspector });
pdfFormFieldReaderContract("pdf-lib", () => new PdfLibFieldReader());
pdfTextInspectorContract("pdf.js", () => node.textInspector);
pdfPageRasterizerContract("pdf.js + @napi-rs/canvas", () => node.rasterizer, new PdfKitFormRenderer(fonts));
signatureInspectorContract("PKI.js", () => new PkijsSignatureInspector());
reviewWorkbookStoreContract("ExcelJS", () => new ExcelJsReviewWorkbookStore());
qrContract("zxing-wasm", () => new ZxingQrReader({ wasmBinary: zxingWasm.buffer.slice(zxingWasm.byteOffset, zxingWasm.byteOffset + zxingWasm.byteLength) as ArrayBuffer }), encoder);
scanRectifierContract("OpenCV.js", () => new OpenCvScanRectifier(loadOpenCvWithRequire), encoder);
imageDecoderContract("@napi-rs/canvas", () => new NodeImageDecoder(), encodePng);
fileSystemReadContract("Node fs", nodeFolder);
fileSystemReadContract("browser FileList", droppedFiles);
selfCheckPageSourceContract("Node fs", async (files) => new NodeSelfCheckPage(files ? (await nodeFolder(files)).root : join(tmpdir(), "no-such-page")));
selfCheckPageSourceContract("bundled in the app (fetch)", async (files) => new FetchedSelfCheckPage(
  Object.fromEntries(Object.keys(files ?? {}).map((path) => [path, `app://${path}`])),
  async (url) => files![url.slice("app://".length)],
));
