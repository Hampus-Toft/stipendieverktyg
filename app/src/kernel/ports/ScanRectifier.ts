/**
 * # ScanRectifier — Port (interface)
 *
 * **What it does:** finds the corner markers in a scan or phone photo of a paper
 * form, and straightens the picture so that it lines up exactly with the
 * original PDF page.
 *
 * **Why it is a port:** finding markers and correcting perspective (a photo taken
 * at an angle makes the page look like a trapezoid) is image-processing work.
 * It is done by an established computer-vision library rather than our own
 * code. The port keeps the library replaceable. Our own code only decides
 * *which* detected corner belongs *where* on the page.
 *
 * **What you will find here:** the {@link ScanRectifier} interface and the
 * {@link DetectedMarker} and {@link PointPair} types.
 *
 * **Implemented by:** `adapters/opencv/OpenCvScanRectifier.ts` (OpenCV.js).
 *
 * @packageDocumentation
 */
import type { GrayImage } from "./PdfPageRasterizer";

/** A corner marker found in a picture. */
export interface DetectedMarker {
  /** The marker's number (it tells which page and corner it is printed on). */
  id: number;
  /**
   * The marker's four corners in picture pixels (x to the right, y downwards),
   * in the marker's own order: top-left, top-right, bottom-right, bottom-left
   * *as printed*. That stays true when the photo is upside down, which is how
   * rotated photos are handled automatically.
   */
  corners: [number, number][];
}

/** "This point in the photo should end up at that point in the straightened picture." */
export interface PointPair {
  /** Pixel position in the photo. */
  from: [number, number];
  /** Pixel position in the result. */
  to: [number, number];
}

/** Finds markers and straightens pictures. */
export interface ScanRectifier {
  /**
   * Finds the corner markers of one marker family in a picture.
   * @param image - The scan or photo.
   * @param dictionary - Marker family name, from `MarkerEncoder.dictionary`.
   * @returns Every marker found (possibly none).
   */
  detectMarkers(image: GrayImage, dictionary: string): Promise<DetectedMarker[]>;
  /**
   * Straightens a picture so that each `from` point lands on its `to` point.
   * Points that do not fit the others (for example a wrongly detected marker)
   * are ignored.
   * @param image - The scan or photo.
   * @param pairs - At least 4 point pairs.
   * @param outWidth - Width of the result in pixels.
   * @param outHeight - Height of the result in pixels.
   * @returns The straightened picture (white where the photo had nothing), or
   *   `null` if the points do not agree well enough to trust the result.
   */
  warp(image: GrayImage, pairs: PointPair[], outWidth: number, outHeight: number): Promise<GrayImage | null>;
}
