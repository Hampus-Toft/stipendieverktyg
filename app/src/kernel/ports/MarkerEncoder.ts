/**
 * # MarkerEncoder — Port (interface)
 *
 * **What it does:** produces the black-and-white square patterns printed on each
 * page: four corner markers (ArUco markers, a kind of simple machine-readable
 * square), and one small QR code that says which form and version the page
 * belongs to.
 *
 * **Why it is a port:** the patterns come from established standards with their
 * own libraries (QR codes) or tables (ArUco). Keeping them behind a port means
 * the marker family could be changed later without touching the page layout.
 * If it is changed, the `ScanRectifier` must be changed to match.
 *
 * **What you will find here:** the {@link MarkerEncoder} interface.
 *
 * **Implemented by:** `adapters/aruco-qrcode/ArucoQrMarkerEncoder.ts`.
 *
 * @packageDocumentation
 */

/**
 * Makes the printable patterns as grids of black/white squares ("modules").
 *
 * @remarks
 * Grids are rows from top to bottom; `true` means a black square.
 */
export interface MarkerEncoder {
  /** Name of the marker family, e.g. `"DICT_4X4_50"`. The scanner side must use the same family. */
  readonly dictionary: string;
  /** Highest marker number available in the family. */
  readonly maxId: number;
  /**
   * The pattern of one corner marker, including its own black border but no
   * white margin around it.
   * @param id - Marker number, 0 to {@link MarkerEncoder.maxId}.
   */
  alignmentMarker(id: number): boolean[][];
  /**
   * A QR code for a short text, without the white margin around it (the layout
   * keeps the area around the code empty instead).
   * @param text - What the code should contain.
   */
  qrCode(text: string): boolean[][];
}
