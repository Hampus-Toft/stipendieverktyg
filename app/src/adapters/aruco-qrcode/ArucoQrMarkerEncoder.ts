/**
 * # ArucoQrMarkerEncoder — Adapter for the `MarkerEncoder` port
 *
 * **Libraries:** `qrcode-generator` (MIT) for QR codes; a data table generated
 * from OpenCV for the ArUco markers (`aruco4x4_50.ts`).
 *
 * **What it does:** gives the black/white square patterns printed on every page:
 * corner markers from the ArUco "4×4, 50 markers" family, and QR codes.
 *
 * **Why a table instead of OpenCV:** OpenCV is about 10 MB. The build side only
 * needs 50 fixed patterns, so they were exported once from OpenCV
 * (`scripts/gen-aruco-table.cjs`). The scan side, which does use OpenCV, then
 * recognises exactly these patterns; the `ScanRectifier` contract test checks it.
 *
 * **What you will find here:** {@link ArucoQrMarkerEncoder}.
 *
 * @packageDocumentation
 */
import qrcode from "qrcode-generator";
import type { MarkerEncoder } from "../../kernel/ports";
import { ARUCO_4X4_50 } from "./aruco4x4_50";

/** Makes ArUco 4×4 markers and QR codes. */
export class ArucoQrMarkerEncoder implements MarkerEncoder {
  readonly dictionary = "DICT_4X4_50";
  readonly maxId = ARUCO_4X4_50.length - 1;

  alignmentMarker(id: number): boolean[][] {
    const bits = ARUCO_4X4_50[id];
    if (!bits) throw new Error(`No ArUco marker with id ${id}`);
    const rows: boolean[][] = [];
    for (let r = 0; r < 6; r++) rows.push([...bits.slice(r * 6, r * 6 + 6)].map((b) => b === "1"));
    return rows;
  }

  /**
   * A QR code for a short text, without the white margin.
   * @remarks Medium error correction (the code survives about 15 % damage).
   *   Text made only of capitals, digits and a few symbols uses the compact
   *   "alphanumeric" mode, which keeps the code as small as possible.
   */
  qrCode(text: string): boolean[][] {
    const qr = qrcode(0, "M");
    qr.addData(text, /^[0-9A-Z $%*+\-./:]*$/.test(text) ? "Alphanumeric" : "Byte");
    qr.make();
    const n = qr.getModuleCount();
    return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, col) => qr.isDark(r, col)));
  }
}
