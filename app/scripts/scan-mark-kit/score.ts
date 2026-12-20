// Scores one photo of a test sheet: for each cell found, markers seen, QR read, ticks read. Mirrors readScannedPage.
import type { GrayImage, PointPair, ScanPorts } from "../../src/kernel/ports";
import { cropImage, enlargeImage } from "../../src/kernel/util/image";
import { inkRatio, INK_THRESHOLD } from "../../src/kernel/import/readFields";
import { CELL_H, CELL_W, MM, TO_TICK, VARIANTS, idCell, markerCorners, qrBox, qrText, tickBoxes } from "./variants";
const S = 3, QR_MARGIN = 6 * MM, QR_PX = 10;
export interface CellScore { cell: number; code: string; markers: number; straightened: boolean; qr: boolean; ticks: boolean; ok: boolean }
/** Scores a photo. Sheets 2 and 4 share marker numbers: both are tried and the one whose codes read wins (ties: `preferSheet4`). */
export async function scorePhoto(scans: ScanPorts, img: GrayImage, preferSheet4 = false): Promise<CellScore[]> {
  const a = await scoreSheet(scans, img, null);
  if (a.length === 0 || a[0].cell !== 4) return a;
  const b = await scoreSheet(scans, img, 3);
  const hits = (r: CellScore[]) => r.filter((c) => c.qr).length;
  return hits(b) > hits(a) || (hits(b) === hits(a) && preferSheet4) ? b : a;
}
async function scoreSheet(scans: ScanPorts, img: GrayImage, forceSheet: number | null): Promise<CellScore[]> {
  const det = await scans.rectifier.detectMarkers(img, "DICT_4X4_50");
  const byCell = new Map<number, Map<number, [number, number][]>>();
  for (const d of det) {
    const cell = Math.floor(d.id / 4);
    if (cell >= VARIANTS.length) continue;
    if (!byCell.has(cell)) byCell.set(cell, new Map());
    byCell.get(cell)!.set(d.id % 4, d.corners);
  }
  if (byCell.size === 0) return [];
  const sheet = forceSheet ?? Math.floor([...byCell.keys()][0] / 4);
  const out: CellScore[] = [];
  for (let cell = sheet * 4; cell < sheet * 4 + 4; cell++) {
    const v = VARIANTS[cell];
    const found = byCell.get(idCell(cell)) ?? new Map();
    const res: CellScore = { cell, code: v.code, markers: found.size, straightened: false, qr: false, ticks: false, ok: false };
    out.push(res);
    if (found.size < 2) continue;
    const pairs: PointPair[] = [...found.entries()].flatMap(([c, corners]) => corners.map((from: [number, number], k: number) => {
      const [x, y] = markerCorners(v, c)[k];
      return { from, to: [x * S, (CELL_H - y) * S] as [number, number] };
    }));
    const warped = await scans.rectifier.warp(img, pairs, Math.round(CELL_W * S), Math.round(CELL_H * S));
    if (!warped) continue;
    res.straightened = true;
    const q = qrBox(v);
    const left = q.x - QR_MARGIN, top = CELL_H - q.y - q.size - QR_MARGIN, size = q.size + 2 * QR_MARGIN;
    const cands: (() => Promise<GrayImage | null>)[] = [
      () => scans.rectifier.warp(img, pairs.map((p) => ({ from: p.from, to: [(p.to[0] / S - left) * QR_PX, (p.to[1] / S - top) * QR_PX] as [number, number] })), Math.round(size * QR_PX), Math.round(size * QR_PX)),
      ...[3, 2].map((f) => async () => enlargeImage(cropImage(warped, left * S, top * S, size * S, size * S), f)),
    ];
    for (const make of cands) {
      const c = await make();
      if (c && (await scans.qr.read(c)).some((t) => t.trim() === qrText(cell))) { res.qr = true; break; }
    }
    const ticked = tickBoxes().map((r) => inkRatio(warped, r, CELL_H, S) > INK_THRESHOLD);
    res.ticks = ticked.every((t, i) => t === TO_TICK[cell].includes(i));
    res.ok = res.qr && res.ticks;
  }
  return out;
}
