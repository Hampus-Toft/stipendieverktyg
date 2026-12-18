// Draws the two A4 test sheets (4 A6 cells each) as one PDF. Usage: tsx kit/make-sheets.ts out.pdf
import PDFDocument from "pdfkit";
import { createWriteStream } from "node:fs";
import { ArucoQrMarkerEncoder } from "../../src/adapters/aruco-qrcode/ArucoQrMarkerEncoder";
import { loadNodeFormFonts } from "../../src/composition/node";
import { CELL_H, CELL_W, CORNERS, INSET, MM, TO_TICK, VARIANTS, markerBox, markerId, qrBox, qrText, tickBoxes } from "./variants";
const enc = new ArucoQrMarkerEncoder();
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
for (let sheet = 0; sheet < 2; sheet++) {
  doc.addPage();
  // cut lines
  doc.save().lineWidth(0.4).strokeColor("#bbbbbb").dash(3, { space: 3 });
  doc.moveTo(CELL_W, 0).lineTo(CELL_W, PH).stroke().moveTo(0, CELL_H).lineTo(2 * CELL_W, CELL_H).stroke();
  doc.restore();
  for (let q = 0; q < 4; q++) {
    const cell = sheet * 4 + q, v = VARIANTS[cell];
    const ox = (q % 2) * CELL_W, oy = Math.floor(q / 2) * CELL_H; // top-left of cell, y-down
    const Y = (yUp: number) => oy + (CELL_H - yUp); // cell y-up -> page y-down
    for (let c = 0; c < 4; c++) {
      const b = markerBox(v, c);
      modules(enc.alignmentMarker(markerId(cell, c)), ox + b.x, Y(b.y + b.size), b.size, v.mkInk);
    }
    const qb = qrBox(v);
    modules(enc.qrCode(qrText(cell)), ox + qb.x, Y(qb.y + qb.size), qb.size, v.qrInk);
    // content, kept clear of marks
    const left = ox + 16 * MM, top = oy + INSET + 8 * MM + 6 * MM;
    doc.fillColor("#000").font("b").fontSize(13).text(`Testruta ${v.code}  (ark ${sheet + 1})`, left, top, { lineBreak: false });
    doc.font("r").fontSize(7.5).fillColor("#5A6270")
      .text(`Markörer ${v.mk} mm ${v.mkInk ? "grå " + v.mkInk : "svart"} · QR ${v.qk} mm ${v.qrInk ? "grå " + v.qrInk : "svart"}`, left, top + 17, { lineBreak: false });
    const fieldY = top + 32;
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
