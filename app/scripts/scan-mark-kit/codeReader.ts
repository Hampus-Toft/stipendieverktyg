// The app's QR reader only looks for QR codes; the kit also needs Data Matrix. Same library (zxing-wasm), same settings.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import type { GrayImage, QrCodeReader } from "../../src/kernel/ports";
export async function kitCodeReader(): Promise<QrCodeReader> {
  const w = await readFile(createRequire(import.meta.url).resolve("zxing-wasm/reader/zxing_reader.wasm"));
  await prepareZXingModule({ overrides: { wasmBinary: w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) } as any, fireImmediately: true });
  return {
    async read(image: GrayImage) {
      const rgba = new Uint8ClampedArray(image.width * image.height * 4);
      for (let i = 0; i < image.pixels.length; i++) { const v = image.pixels[i]; rgba[i * 4] = v; rgba[i * 4 + 1] = v; rgba[i * 4 + 2] = v; rgba[i * 4 + 3] = 255; }
      const data = { data: rgba, width: image.width, height: image.height, colorSpace: "srgb" } as unknown as ImageData;
      const res = await readBarcodes(data, { formats: ["QRCode", "DataMatrix"], tryHarder: true, maxNumberOfSymbols: 4 });
      return res.filter((r) => r.isValid && r.text).map((r) => r.text);
    },
  };
}
