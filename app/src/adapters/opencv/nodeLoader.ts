/**
 * # Node loader for OpenCV — Adapter helper
 *
 * **What it does:** loads OpenCV.js in Node (command line and tests).
 *
 * **Why a separate loader:** in Node, OpenCV must be loaded with `require`. Loading
 * it as an ES module through the test runner wraps it in a way that breaks it.
 * Kept in its own file because it uses Node-only APIs that must not end up in
 * the app.
 *
 * @packageDocumentation
 */
import { createRequire } from "node:module";
import type { LoadOpenCv } from "./OpenCvScanRectifier";

/** Loads OpenCV in Node. */
export const loadOpenCvWithRequire: LoadOpenCv = async () => {
  const require = createRequire(import.meta.url);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let cv: any = require("@techstark/opencv-js");
  if (cv instanceof Promise) cv = (await cv.then((m: unknown) => ({ m }))).m;
  if (!cv.Mat) await new Promise<void>((resolve) => { cv.onRuntimeInitialized = () => resolve(); });
  return { cv };
};
