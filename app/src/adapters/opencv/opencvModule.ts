/**
 * # OpenCV import - Adapter helper
 *
 * **What it does:** imports OpenCV.js and hands it out through a plain function.
 *
 * **Why this file exists:** OpenCV's module has a `then` function, so JavaScript
 * mistakes it for a promise when it is loaded with `await import(...)`, and loading
 * fails. Importing it here, and loading *this* small file lazily, avoids that.
 * It also makes the bundler put OpenCV in its own file that is only downloaded
 * when needed.
 *
 * @packageDocumentation
 */
import cv from "@techstark/opencv-js";

/** The OpenCV module (possibly still initialising). */
export function rawOpenCv(): unknown {
  return cv;
}
