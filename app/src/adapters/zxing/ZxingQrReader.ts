/**
 * # ZxingQrReader - Adapter for the `QrCodeReader` port
 *
 * **Library:** `zxing-wasm` (MIT). This is ZXing, the most widely used barcode
 * reader (zxing-cpp), compiled to WebAssembly.
 *
 * **What it does:** reads the QR code on scanned and photographed paper forms.
 *
 * **Why this library:** in tests on photographed pages it decoded codes that
 * OpenCV's QR reader missed.
 *
 * **Good to know:** by default zxing-wasm downloads its WebAssembly file from the
 * internet (a CDN). The app must work offline, so the composition root always
 * passes the copy bundled with the app: the file's bytes in Node, a local
 * address in the app.
 *
 * **What you will find here:** {@link ZxingQrReader} and {@link ZxingWasmSource}.
 *
 * @packageDocumentation
 */
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import type { GrayImage, QrCodeReader } from "../../kernel/ports";

/** Where zxing's WebAssembly file comes from: its bytes, or a local address. */
export type ZxingWasmSource = { wasmBinary: ArrayBuffer } | { wasmUrl: string };

/** Reads QR codes with zxing. */
export class ZxingQrReader implements QrCodeReader {
  private ready: Promise<unknown> | null = null;

  /** @param source - The bundled WebAssembly file (never the internet). */
  constructor(private readonly source: ZxingWasmSource) {}

  /** Loads zxing's WebAssembly once, from the bundled file. */
  private prepare(): Promise<unknown> {
    this.ready ??= Promise.resolve(
      prepareZXingModule({
        overrides: "wasmBinary" in this.source
          ? { wasmBinary: this.source.wasmBinary }
          : { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? (this.source as { wasmUrl: string }).wasmUrl : prefix + path) },
        fireImmediately: true,
      }),
    );
    return this.ready;
  }

  async read(image: GrayImage): Promise<string[]> {
    await this.prepare();
    const rgba = new Uint8ClampedArray(image.width * image.height * 4);
    for (let i = 0; i < image.pixels.length; i++) {
      const v = image.pixels[i];
      rgba[i * 4] = v;
      rgba[i * 4 + 1] = v;
      rgba[i * 4 + 2] = v;
      rgba[i * 4 + 3] = 255;
    }
    const imageData = {
      data: rgba,
      width: image.width,
      height: image.height,
      colorSpace: "srgb",
    } as unknown as ImageData;
    const results = await readBarcodes(imageData, { formats: ["QRCode"], tryHarder: true, maxNumberOfSymbols: 4 });
    return results.filter((r) => r.isValid && r.text).map((r) => r.text);
  }
}
