/**
 * # Paper copies - Kernel logic (importing)
 *
 * **What it does:** reads a scanned or photographed paper form. It works out
 * which form and page the picture shows, straightens it, reads the ticks, and
 * lists the handwritten text fields that a person must read.
 *
 * **Steps for each picture:**
 * 1. Find the corner markers. Their numbers say which page this is.
 * 2. Straighten the picture onto the page. All forms share the same marker
 *    positions, so this works before we know which form it is.
 * 3. Read the QR code at its known position. It gives the form version.
 * 4. Read the ticks with the same darkness measure as for flattened forms.
 *
 * Pages from one or several files are then merged per form, so an applicant may
 * send one photo per page.
 *
 * **Why this split between our code and libraries:** OpenCV (behind
 * `ScanRectifier`) does the image processing; zxing (behind `QrCodeReader`) reads
 * QR codes. This file only decides which detected point belongs where and what
 * the result means.
 *
 * **Limits:** handwriting is not read (too unreliable); those fields are listed
 * for manual entry. Signatures on paper must be checked by a person.
 *
 * **What you will find here:** {@link readScannedPage}, {@link mergeScannedPages},
 * {@link scannedFormWarnings} and their result types.
 *
 * @packageDocumentation
 */
import { msg, type Message } from "../i18n/messages";
import type { GrayImage, PointPair, ScanPorts } from "../ports";
import type { TemplateEntry, TemplateIndex } from "../model/template";
import {
  A4_HEIGHT,
  A4_WIDTH,
  MARKER_DICTIONARY,
  MM,
  markerCorners,
  markerPageCorner,
  markerPlacements,
  parseQrPayload,
  qrPlacement,
} from "../model/scanMarks";
import { cropImage, enlargeImage } from "../util/image";
import {
  applyTick,
  INK_THRESHOLD,
  inkRatio,
  RENDER_SCALE,
  type Values,
} from "./readFields";

/** What was found on one scanned page. */
export interface ScanPageResult {
  /** The form version, when the QR code was read. */
  entry: TemplateEntry | null;
  /** Page, 0 for the first, when the markers were found. */
  page: number | null;
  /** Tick answers on this page. */
  values: Values;
  /** Text fields on this page that a person must read. */
  manual: string[];
  /** How many corner markers were found (0-4). */
  markersFound: number;
  /** Why the page could not be read, or `null` on success. */
  note: Message | null;
}

/** Minimum markers needed for a trustworthy alignment (each gives 4 points). */
export const MIN_MARKERS = 2;
/** White margin included around the QR code when cutting it out. */
const QR_CROP_MARGIN = 6 * MM;
/** Enlargements tried on the cut-out QR code. */
const QR_ENLARGE = [3, 2];

/** Pixels per point for the dedicated high-resolution QR crop. */
const QR_PX_PER_PT = 10;

/**
 * Reads the page's QR code, trying the most promising picture first:
 * a sharp, high-resolution straightening of just the QR area, then enlarged
 * cut-outs of the straightened page, then the whole original photo.
 */
async function readQr(scans: ScanPorts, img: GrayImage, pairs: PointPair[], warped: GrayImage, pageH: number) {
  const S = RENDER_SCALE;
  const q = qrPlacement(A4_WIDTH, A4_HEIGHT);
  const left = q.x - QR_CROP_MARGIN;
  const top = pageH - q.y - q.size - QR_CROP_MARGIN;
  const size = q.size + 2 * QR_CROP_MARGIN;
  const candidates: (() => Promise<GrayImage | null>)[] = [
    // 1. warp only the QR area straight from the photo, at high resolution
    () => scans.rectifier.warp(
      img,
      pairs.map((p) => ({ from: p.from, to: [(p.to[0] / S - left) * QR_PX_PER_PT, (p.to[1] / S - top) * QR_PX_PER_PT] as [number, number] })),
      Math.round(size * QR_PX_PER_PT),
      Math.round(size * QR_PX_PER_PT),
    ),
    // 2. the same area from the already straightened page, enlarged
    ...QR_ENLARGE.map((f) => async () => enlargeImage(cropImage(warped, left * S, top * S, size * S, size * S), f)),
    // 3. the whole original photo
    async () => img,
  ];
  for (const make of candidates) {
    const candidate = await make();
    if (!candidate) continue;
    const hit = (await scans.qr.read(candidate)).map(parseQrPayload).find((p) => p !== null);
    if (hit) return hit;
  }
  return null;
}

/**
 * Reads one scanned page.
 * @param scans - The scan adapters.
 * @param img - The scan or photo.
 * @param index - Every known form version.
 * @returns What was found. When `note` is not empty, the page could not be read
 *   and must be reviewed by a person.
 */
export async function readScannedPage(scans: ScanPorts, img: GrayImage, index: TemplateIndex): Promise<ScanPageResult> {
  const result = (note: Message, extra: Partial<ScanPageResult> = {}): ScanPageResult =>
    ({
      entry: null,
      page: null,
      values: {},
      manual: [],
      markersFound: 0,
      note,
      ...extra,
    });

  // 1. markers -> page
  const detected = await scans.rectifier.detectMarkers(img, MARKER_DICTIONARY);
  const byPage = new Map<number, Map<number, [number, number][]>>();
  for (const d of detected) {
    const { page } = markerPageCorner(d.id);
    if (!byPage.has(page)) byPage.set(page, new Map());
    byPage.get(page)!.set(d.id, d.corners);
  }
  const [page, found] = [...byPage.entries()].sort((a, b) => b[1].size - a[1].size)[0] ?? [null, new Map()];
  if (page === null) return result(msg("import-log-warning-noCornerMarks"));
  if (found.size < MIN_MARKERS) return result(msg("import-log-warning-tooFewCornerMarks", { found: found.size }), { page, markersFound: found.size });

  // 2. straighten onto the page
  const S = RENDER_SCALE;
  const expected = new Map(markerPlacements(page, A4_WIDTH, A4_HEIGHT).map((m) => [m.id, markerCorners(m)]));
  const pairs: PointPair[] = [...found.entries()]
    .filter(([id]) => expected.has(id))
    .flatMap(([id, corners]) => corners.map((from, k) => {
      const [x, y] = expected.get(id)![k];
      return { from, to: [x * S, (A4_HEIGHT - y) * S] as [number, number] };
    }));
  const warped = await scans.rectifier.warp(img, pairs, Math.round(A4_WIDTH * S), Math.round(A4_HEIGHT * S));
  if (!warped) return result(msg("import-log-warning-cannotStraighten"), { page, markersFound: found.size });

  // 3. QR -> template
  const qr = await readQr(scans, img, pairs, warped, A4_HEIGHT);
  if (!qr) return result(msg("import-log-warning-qrUnreadable"), { page, markersFound: found.size });
  const entry = Object.values(index).find((e) => e.hash === qr.hash && e.scan) ?? null;
  if (!entry || !entry.scan) return result(msg("import-log-warning-unknownFormVersionCode", { code: qr.hash }), { page, markersFound: found.size });
  if (qr.page !== page) return result(msg("import-log-warning-qrPageMismatch", { qrPage: qr.page + 1, markerPage: page + 1 }), { entry, page, markersFound: found.size });

  // 4. ticks
  const values: Values = {};
  const manual: string[] = [];
  for (const f of entry.fields) {
    if (f.page !== page) continue;
    if (f.kind === "check" || f.kind === "radio") {
      applyTick(values, f, inkRatio(warped, f.rect, entry.scan.pageHeight, S) > INK_THRESHOLD, entry);
    } else {
      values[f.name] = "";
      manual.push(f.name);
    }
  }
  return {
    entry,
    page,
    values,
    manual,
    markersFound: found.size,
    note: null,
  };
}

/** All scanned pages of one form version from one applicant, merged. */
export interface ScannedForm {
  /** The form version. */
  entry: TemplateEntry;
  /** The files the pages came from. */
  files: string[];
  /** Pages found (0 for the first). */
  pages: Set<number>;
  /** Tick answers from all pages. */
  values: Values;
  /** Text fields a person must read. */
  manual: string[];
}

/**
 * Groups successfully read pages by form version and merges their answers.
 * @param results - Every read page with the name of the file it came from.
 */
export function mergeScannedPages(results: { file: string; result: ScanPageResult }[]): ScannedForm[] {
  const byTemplate = new Map<string, ScannedForm>();
  for (const { file, result } of results) {
    if (!result.entry || result.page === null || result.note) continue;
    const key = `${result.entry.id}-${result.entry.lang}-${result.entry.hash}`;
    let form = byTemplate.get(key);
    if (!form) {
      form = {
        entry: result.entry,
        files: [],
        pages: new Set(),
        values: {},
        manual: [],
      };
      byTemplate.set(key, form);
    }
    if (!form.files.includes(file)) form.files.push(file);
    form.pages.add(result.page);
    Object.assign(form.values, result.values);
    form.manual.push(...result.manual);
  }
  return [...byTemplate.values()];
}

/** Notes for the reviewer about a paper form: check signatures by hand, missing pages, fields to read by hand. */
export function scannedFormWarnings(form: ScannedForm): Message[] {
  const w: Message[] = [msg("import-log-warning-paperCheckSignatures")];
  const total = form.entry.scan?.pages ?? 1;
  const missing = [...Array(total).keys()].filter((p) => !form.pages.has(p)).map((p) => p + 1);
  if (missing.length) w.push(msg("import-log-warning-pagesMissing", { pages: missing.join(", ") }));
  if (form.manual.length) w.push(msg("import-log-warning-handwrittenFields", { count: form.manual.length }));
  return w;
}
