/**
 * # ArUco table generator - Development script
 *
 * **What it does:** asks OpenCV for the 50 patterns of the `DICT_4X4_50` marker
 * family and writes them to `src/adapters/aruco-qrcode/aruco4x4_50.ts`, so the
 * form builder can print markers without loading OpenCV.
 *
 * **When to run:** only if the marker family is changed. Run from the `app` folder:
 * `node scripts/gen-aruco-table.cjs`
 */
const fs = require("fs");
const cvm = require("@techstark/opencv-js");
(async () => {
  let cv = cvm;
  if (cv instanceof Promise) cv = await cv;
  else if (!cv.Mat) await new Promise((r) => (cv.onRuntimeInitialized = r));
  const dict = cv.getPredefinedDictionary(cv.DICT_4X4_50);
  const out = [];
  for (let id = 0; id < 50; id++) {
    const img = new cv.Mat();
    cv.generateImageMarker(dict, id, 6, img, 1);
    let s = "";
    for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) s += img.ucharPtr(y, x)[0] < 128 ? "1" : "0";
    out.push(s);
    img.delete();
  }
  const header = "/**\n * ArUco DICT_4X4_50 marker images (6x6 modules incl. the black border, row-major,\n * \"1\" = black), generated with OpenCV cv.generateImageMarker(DICT_4X4_50, id, 6, 1).\n * Data only; regenerate with scripts/gen-aruco-table.cjs if the dictionary changes.\n */\n";
  fs.writeFileSync("src/adapters/aruco-qrcode/aruco4x4_50.ts", header + "export const ARUCO_4X4_50: readonly string[] = [\n" + out.map((code) => ` ${JSON.stringify(code)},\n`).join("") + "];\n");
})();
