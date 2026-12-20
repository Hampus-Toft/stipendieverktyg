// Draws the two A4 test sheets (4 A6 cells each) as one PDF. Usage: tsx kit/make-sheets.ts out.pdf
import PDFDocument from "pdfkit";
import { createWriteStream } from "node:fs";
import { ArucoQrMarkerEncoder } from "../../src/adapters/aruco-qrcode/ArucoQrMarkerEncoder";
import { loadNodeFormFonts } from "../../src/composition/node";
import { CELL_H, CELL_W, CORNERS, INSET, MM, SHEETS, sheetLabel, TO_TICK, VARIANTS, markerBox, markerId, qrBox, qrText, tickBoxes } from "./variants";
const enc = new ArucoQrMarkerEncoder();
// Data Matrix codes come from zxing-wasm's writer (zxing-wasm is already a dependency, for reading).
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { prepareZXingModule } from "zxing-wasm/writer";
const ww = await readFile(createRequire(import.meta.url).resolve("zxing-wasm/writer/zxing_writer.wasm"));
const writer: any = await prepareZXingModule({ overrides: { wasmBinary: ww.buffer.slice(ww.byteOffset, ww.byteOffset + ww.byteLength) } as any, fireImmediately: true });
function dataMatrix(text: string): boolean[][] {
  const r = writer.writeBarcodeFromText(text, { format: "DataMatrix", options: "forceSquare", scale: 1, rotate: 0, invert: false, addHRT: false, addQuietZones: false });
  if (r.error) throw new Error(r.error);
  const { width, height, data } = r.symbol;
  return Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => data[y * width + x] < 128));
}
const fonts = await loadNodeFormFonts();
const doc = new PDFDocument({ size: "A4", margin: 0, autoFirstPage: false, info: { Title: "Scan mark test sheets" } });
doc.pipe(createWriteStream(process.argv[2]));
const f: any = fonts as any;
const reg = f.regular ?? Object.values(f)[0], bold = f.bold ?? reg;
doc.registerFont("r", Buffer.from(reg)); doc.registerFont("b", Buffer.from(bold));
const PH = 841.89;
const grey = (v: number) => { const h = v.toString(16).padStart(2, "0"); return `#${h}${h}${h}`; };
function modules(m: boolean[][], ox: number, oyTop: number, size: number, ink: number) {
  const n = m.length, c = size / n;
  doc.fillColor(grey(ink));
  m.forEach((row, r) => {
    let k = 0;
    while (k < row.length) {
      if (!row[k]) { k++; continue; }
      const start = k;
      while (k < row.length && row[k]) k++;
      doc.rect(ox + start * c, oyTop + r * c, (k - start) * c, c);
    }
  });
  doc.fill();
}
/** A made-up seal (no real logo): rings, rays, a star and lettering, 80 mm across, centred near the cell's outer page corner so about half of it leaves the paper. */
function seal(ox: number, oy: number, q: number, ink: number) {
  const r = 40 * MM;
  const cx = ox + (q % 2 ? CELL_W - 12 * MM : 12 * MM), cy = oy + (q < 2 ? 12 * MM : CELL_H - 12 * MM);
  const col = grey(ink);
  doc.save().rect(ox, oy, CELL_W, CELL_H).clip();
  doc.lineWidth(3).strokeColor(col).circle(cx, cy, r).stroke().lineWidth(1.2).circle(cx, cy, r - 6).stroke().circle(cx, cy, r * 0.55).stroke();
  for (let a = 0; a < 48; a++) { const t = (a / 48) * 2 * Math.PI; doc.moveTo(cx + Math.cos(t) * r * 0.58, cy + Math.sin(t) * r * 0.58).lineTo(cx + Math.cos(t) * (r - 9), cy + Math.sin(t) * (r - 9)).lineWidth(0.8).stroke(); }
  const pts: number[][] = []; for (let k = 0; k < 10; k++) { const t = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.22 : r * 0.5; pts.push([cx + Math.cos(t) * rr, cy + Math.sin(t) * rr]); }
  doc.polygon(...(pts as [number, number][])).fillColor(col).fill();
  doc.font("b").fontSize(11).fillColor(col);
  const word = "SIGILLUM · NATIONIS · TESTENSIS · MMXXVI · ";
  [...word].forEach((ch, k) => { const t = (k / word.length) * 2 * Math.PI; doc.save().translate(cx + Math.cos(t) * (r - 3.5 - 8), cy + Math.sin(t) * (r - 3.5 - 8)).rotate((t * 180) / Math.PI + 90).text(ch, -3, -5, { lineBreak: false }).restore(); });
  doc.restore();
}
for (let sheet = 0; sheet < SHEETS; sheet++) {
  doc.addPage();
  // cut lines
  doc.save().lineWidth(0.4).strokeColor("#bbbbbb").dash(3, { space: 3 });
  doc.moveTo(CELL_W, 0).lineTo(CELL_W, PH).stroke().moveTo(0, CELL_H).lineTo(2 * CELL_W, CELL_H).stroke();
  doc.restore();
  for (let q = 0; q < 4; q++) {
    const cell = sheet * 4 + q, v = VARIANTS[cell];
    const ox = (q % 2) * CELL_W, oy = Math.floor(q / 2) * CELL_H; // top-left of cell, y-down
    const Y = (yUp: number) => oy + (CELL_H - yUp); // cell y-up -> page y-down
    if (v.logoInk !== undefined) seal(ox, oy, q, v.logoInk);
    for (let c = 0; c < 4; c++) {
      const b = markerBox(v, c);
      const qz = (v.quiet ?? 0) * MM;
      doc.fillColor("#ffffff").rect(ox + b.x - qz, Y(b.y + b.size) - qz, b.size + 2 * qz, b.size + 2 * qz).fill();
      modules(enc.alignmentMarker(markerId(cell, c)), ox + b.x, Y(b.y + b.size), b.size, v.mkInk);
    }
    const qb = qrBox(v);
    const qq = (v.quiet ?? 0) * MM + (v.logoInk !== undefined ? 1.5 * MM : 0); // a QR code needs its own white margin over a logo
    if (qq) doc.fillColor("#ffffff").rect(ox + qb.x - qq, Y(qb.y + qb.size) - qq, qb.size + 2 * qq, qb.size + 2 * qq).fill();
    modules(v.sym === "dm" ? dataMatrix(qrText(cell)) : enc.qrCode(qrText(cell)), ox + qb.x, Y(qb.y + qb.size), qb.size, v.qrInk);
    // content, kept clear of marks
    const left = ox + 16 * MM, top = oy + INSET + 8 * MM + 6 * MM;
    doc.fillColor("#000").font("b").fontSize(13).text(`Testruta ${v.code}  (ark ${sheetLabel(sheet)})`, left, top, { lineBreak: false });
    doc.font("r").fontSize(7.5).fillColor("#5A6270")
      .text(`Markörer ${v.mk} mm ${v.mkInk ? "grå " + v.mkInk : "svart"} · ${v.sym === "dm" ? "Data Matrix" : "QR"} ${v.qk} mm ${v.qrInk ? "grå " + v.qrInk : "svart"}`, left, top + 17, { lineBreak: false });
    if (v.logoInk !== undefined) doc.text(`Logga grå ${v.logoInk} under markörerna · vit kant runt markör ${v.quiet} mm`, left, top + 26, { lineBreak: false });
    const fieldY = top + 38;
    for (const [i, lbl] of ["Namn", "Personnummer", "E-post"].entries()) {
      doc.fillColor("#000").font("r").fontSize(8).text(lbl, left, fieldY + i * 18 + 3, { lineBreak: false });
      doc.rect(left + 70, fieldY + i * 18, 142, 13).fillAndStroke("#EEF3FB", "#7A8CA8");
    }
    doc.fillColor("#000").font("b").fontSize(8.5).text(`Kryssa i ruta ${TO_TICK[cell].map((t) => t + 1).join(" och ")} med penna:`, left, Y(62 * MM + 5 * MM) - 18, { lineBreak: false });
    tickBoxes().forEach(([x0, y0, x1, y1], i) => {
      doc.lineWidth(0.8).rect(ox + x0, Y(y1), x1 - x0, y1 - y0).fillAndStroke("#ffffff", "#7A8CA8");
      doc.fillColor("#000").font("r").fontSize(8).text(String(i + 1), ox + x1 + 4, Y(y1) + 3, { lineBreak: false });
    });
    doc.font("r").fontSize(7).fillColor("#5A6270").text(
      "Jag intygar att uppgifterna ovan är riktiga. Ansökan ska vara nationen tillhanda senast den sista april. Ofullständiga ansökningar behandlas inte.",
      left, Y(36 * MM), { width: CELL_W - 32 * MM });
  }
}
doc.end();
