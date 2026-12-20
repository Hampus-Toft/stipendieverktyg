// Scan-mark test kit: the variants, and where everything sits in one A6 cell (points, PDF y-up within the cell).
export const MM = 72 / 25.4;
export const CELL_W = 105 * MM, CELL_H = 148.5 * MM; // A4 split in 2x2
export const INSET = 6 * MM;
export interface Variant { code: string; mk: number; mkInk: number; qk: number; qrInk: number; note: string; logoInk?: number; quiet?: number; sym?: "dm" }
// sheet 1 = cells 0-3, sheet 2 = cells 4-7 (top-left, top-right, bottom-left, bottom-right)
export const VARIANTS: Variant[] = [
  { code: "A", mk: 8, mkInk: 0, qk: 8, qrInk: 0, note: "today" },
  { code: "B", mk: 6, mkInk: 120, qk: 8, qrInk: 0, note: "recommended" },
  { code: "C", mk: 5, mkInk: 140, qk: 8, qrInk: 0, note: "minimal" },
  { code: "D", mk: 4, mkInk: 0, qk: 8, qrInk: 0, note: "tiny black" },
  { code: "E", mk: 6, mkInk: 120, qk: 7, qrInk: 0, note: "QR 7 mm" },
  { code: "F", mk: 6, mkInk: 120, qk: 6, qrInk: 0, note: "QR 6 mm" },
  { code: "G", mk: 6, mkInk: 120, qk: 8, qrInk: 70, note: "grey QR" },
  { code: "H", mk: 6, mkInk: 160, qk: 8, qrInk: 0, note: "light markers" },
  // sheet 3: a large logo bleeding off the outer corner, under the markers (grey = how a colour logo prints in black and white)
  { code: "I", mk: 6, mkInk: 120, qk: 8, qrInk: 0, note: "faint logo, white margin", logoInk: 210, quiet: 2 },
  { code: "J", mk: 6, mkInk: 120, qk: 8, qrInk: 0, note: "dark logo, white margin", logoInk: 140, quiet: 2 },
  { code: "K", mk: 6, mkInk: 120, qk: 8, qrInk: 0, note: "faint logo, no margin", logoInk: 210, quiet: 0 },
  { code: "L", mk: 8, mkInk: 0, qk: 8, qrInk: 0, note: "today's markers, dark logo, white margin", logoInk: 140, quiet: 2 },
  // sheet 4 (printed as "ark 5"): Data Matrix instead of QR. The marker family has only 50 numbers, so these cells
  // reuse the marker numbers of sheet 2 (E-H, same 6 mm markers); the reader tells them apart by the code it reads.
  { code: "M", mk: 6, mkInk: 120, qk: 6, qrInk: 0, note: "Data Matrix 6 mm", sym: "dm" },
  { code: "N", mk: 6, mkInk: 120, qk: 5, qrInk: 0, note: "Data Matrix 5 mm", sym: "dm" },
  { code: "O", mk: 6, mkInk: 120, qk: 4.5, qrInk: 0, note: "Data Matrix 4.5 mm", sym: "dm" },
  { code: "P", mk: 6, mkInk: 120, qk: 8, qrInk: 0, note: "QR 8 mm (control, same as B)" },
];
/** Printed sheet number (1-based) of a sheet index; the Data Matrix sheet is printed as 5 because page 4 of the print pack is taken. */
export const sheetLabel = (sheet: number) => (sheet === 3 ? 5 : sheet + 1);
/** Cells whose marker numbers are reused. */
export const idCell = (cell: number) => (cell >= 12 ? cell - 8 : cell);
export const SHEETS = Math.ceil(VARIANTS.length / 4);
export const CORNERS = ["tl", "tr", "br", "bl"] as const;
export const markerId = (cell: number, c: number) => idCell(cell) * 4 + c;
/** Marker box (x, y bottom-left, size) in cell points, y-up. */
export function markerBox(v: Variant, c: number) {
  const s = v.mk * MM, i = INSET;
  const pos = [[i, CELL_H - i - s], [CELL_W - i - s, CELL_H - i - s], [CELL_W - i - s, i], [i, i]][c];
  return { x: pos[0], y: pos[1], size: s };
}
export function markerCorners(v: Variant, c: number): [number, number][] {
  const m = markerBox(v, c);
  return [[m.x, m.y + m.size], [m.x + m.size, m.y + m.size], [m.x + m.size, m.y], [m.x, m.y]];
}
export function qrBox(v: Variant) {
  const s = v.qk * MM;
  return { x: (CELL_W - s) / 2, y: CELL_H - INSET - s, size: s };
}
export const qrText = (cell: number) => (VARIANTS[cell].sym === "dm" ? String(9000000000 + cell) : `GH:7E57${String(cell).padStart(2, "0")}:${cell + 1}`);
/** Six tick boxes, 2 rows x 3; returns [x0,y0,x1,y1] in cell points y-up. */
export function tickBoxes(): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const s = 5 * MM;
  for (let r = 0; r < 2; r++) for (let k = 0; k < 3; k++) {
    const x = 16 * MM + k * 28 * MM, y = 62 * MM - r * 12 * MM;
    out.push([x, y, x + s, y + s]);
  }
  return out;
}
/** Which boxes (0-5) the tester ticks by hand in each cell. */
export const TO_TICK: number[][] = [[0, 4], [1, 5], [2, 3], [0, 5], [1, 3], [2, 4], [0, 4], [1, 5], [2, 3], [0, 5], [1, 4], [2, 3], [0, 4], [1, 5], [2, 3], [0, 5]];
