/**
 * # OpenCvScanRectifier - Adapter for the `ScanRectifier` port
 *
 * **Library:** `@techstark/opencv-js` (Apache-2.0). This is OpenCV, the standard
 * computer-vision library, compiled to WebAssembly so it runs in the app and in Node.
 *
 * **What it does:**
 * - finds ArUco corner markers in a scan or photo (`ArucoDetector`)
 * - works out how the photo is tilted and stretched compared with the page
 *   (a "homography", estimated with RANSAC, which ignores points that do not fit)
 * - redraws the photo straight (`warpPerspective`)
 *
 * **Good to know:**
 * - OpenCV is large (about 15 MB of JavaScript) and is only loaded the first time
 *   a paper copy is imported. The composition root passes in how to load it,
 *   because the app and Node load it differently.
 * - OpenCV's QR decoder proved weak on small codes in photos, so QR reading is a
 *   separate port with its own library (zxing).
 *
 * **What you will find here:** {@link OpenCvScanRectifier}, the {@link LoadOpenCv}
 * type and the app's loader {@link loadOpenCvFromPackage}.
 *
 * @packageDocumentation
 */
import type {
  DetectedMarker,
  GrayImage,
  PointPair,
  ScanRectifier,
} from "../../kernel/ports";

/** The OpenCV module. It has no usable TypeScript types, so this file keeps its use small and explicit. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CV = any;

/**
 * A function that loads OpenCV.
 * @remarks Returns `{ cv }` rather than the module itself: the module has a
 * `then` function, so returning it directly from an `async` function would
 * make JavaScript treat it as a promise and wait for it forever.
 */
export type LoadOpenCv = () => Promise<{ cv: CV }>;

/** Loads OpenCV in the app (through the bundler, as a separate, lazily loaded file). */
export const loadOpenCvFromPackage: LoadOpenCv = async () => {
  const { rawOpenCv } = await import("./opencvModule");
  let cv: CV = rawOpenCv();
  if (cv instanceof Promise) cv = (await cv.then((m: CV) => ({ m }))).m;
  if (!cv.Mat) await new Promise<void>((resolve) => { cv.onRuntimeInitialized = () => resolve(); });
  return { cv };
};

/** A straightening is trusted only if at least {@link MIN_AGREEING} of the points land within this many pixels of their target. */
const MAX_ERROR_PX = 8;
/** Share of points that must agree (75 % tolerates one wrong marker out of four). */
const MIN_AGREEING = 0.75;

/** Finds markers and straightens pictures with OpenCV. */
export class OpenCvScanRectifier implements ScanRectifier {
  private cvPromise: Promise<{ cv: CV }> | null = null;

  /** @param load - How to load OpenCV (differs between the app and Node). */
  constructor(private readonly load: LoadOpenCv = loadOpenCvFromPackage) {}

  /** OpenCV, loaded on first use. */
  private async cv(): Promise<CV> {
    this.cvPromise ??= this.load();
    return (await this.cvPromise).cv;
  }

  /** Copies a picture into OpenCV's image type. Remember to `delete()` it: OpenCV memory is not freed automatically. */
  private toMat(cv: CV, img: GrayImage): CV {
    const mat = new cv.Mat(img.height, img.width, cv.CV_8UC1);
    mat.data.set(img.pixels);
    return mat;
  }

  async detectMarkers(image: GrayImage, dictionary: string): Promise<DetectedMarker[]> {
    const cv = await this.cv();
    if (cv[dictionary] === undefined) throw new Error(`Unknown marker dictionary ${dictionary}`);
    const mat = this.toMat(cv, image);
    const dict = cv.getPredefinedDictionary(cv[dictionary]);
    const params = new cv.aruco_DetectorParameters();
    const refine = new cv.aruco_RefineParameters(10, 3, true);
    const detector = new cv.aruco_ArucoDetector(dict, params, refine);
    const corners = new cv.MatVector();
    const ids = new cv.Mat();
    const rejected = new cv.MatVector();
    try {
      detector.detectMarkers(mat, corners, ids, rejected);
      const out: DetectedMarker[] = [];
      for (let i = 0; i < corners.size(); i++) {
        const c = corners.get(i);
        const d = c.data32F;
        out.push({
          id: ids.data32S[i],
          corners: [
            [d[0], d[1]],
            [d[2], d[3]],
            [d[4], d[5]],
            [d[6], d[7]],
          ],
        });
        c.delete();
      }
      return out;
    } finally {
      [
        mat,
        corners,
        ids,
        rejected,
        detector,
        params,
        refine,
        dict,
      ].forEach((o) => o?.delete?.());
    }
  }

  /**
   * Straightens a picture so that each `from` point lands on its `to` point.
   * @returns The straightened picture, or `null` unless at least 75 % of the
   *   points land within 8 pixels of their target (this tolerates one wrongly
   *   detected marker out of four).
   */
  async warp(image: GrayImage, pairs: PointPair[], outWidth: number, outHeight: number): Promise<GrayImage | null> {
    if (pairs.length < 4) return null;
    const cv = await this.cv();
    const src = cv.matFromArray(pairs.length, 1, cv.CV_32FC2, pairs.flatMap((p) => p.from));
    const dst = cv.matFromArray(pairs.length, 1, cv.CV_32FC2, pairs.flatMap((p) => p.to));
    const mat = this.toMat(cv, image);
    const out = new cv.Mat();
    let H: CV = null;
    try {
      H = cv.findHomography(src, dst, cv.RANSAC, 5.0);
      if (!H || H.empty()) return null;
      const h = H.data64F;
      const errors = pairs.map(({ from: [x, y], to: [u, v] }) => {
        const w = h[6] * x + h[7] * y + h[8];
        return Math.hypot((h[0] * x + h[1] * y + h[2]) / w - u, (h[3] * x + h[4] * y + h[5]) / w - v);
      }).sort((a, b) => a - b);
      if (errors[Math.ceil(errors.length * MIN_AGREEING) - 1] > MAX_ERROR_PX) return null;
      cv.warpPerspective(mat, out, H, new cv.Size(outWidth, outHeight), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(255));
      return { width: outWidth, height: outHeight, pixels: new Uint8Array(out.data) };
    } finally {
      [
        src,
        dst,
        mat,
        out,
        H,
      ].forEach((o) => o?.delete?.());
    }
  }
}
