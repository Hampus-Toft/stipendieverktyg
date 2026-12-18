/**
 * # Scan marks - Model (shared rules)
 *
 * **What it is:** where the alignment marks for paper copies are printed on every
 * page. There are four corner markers and one QR code.
 *
 * **Why it exists:** some applications will still arrive on paper. Each page
 * therefore carries:
 * - four **corner markers** (ArUco squares). They let the program straighten a
 *   scan or a crooked phone photo so it lines up exactly with the original page.
 *   Their numbers also tell which page and corner they are, so an upside-down
 *   photo is turned the right way automatically.
 * - one small **QR code** in the top margin that says which form version and page
 *   this is (`GH:848631:1`).
 *
 * The builder (which draws the marks) and the importer (which looks for them)
 * both use the rules in this file, so they can never disagree.
 *
 * **Placement rules** (checked by `test/kernel/scanMarks.test.ts` on every page
 * of every real form):
 * 1. Everything sits 8 mm in from the paper edge. Printers cannot print the
 *    outermost 3-6.35 mm of a sheet, so the marks are never cut off or moved.
 * 2. Each mark, including a white margin around it that the detectors need,
 *    stays outside the form's content and footer, so it never covers anything
 *    the applicant has to read or fill in.
 *
 * **What you will find here:** size constants, {@link markerPlacements},
 * {@link markerCorners}, {@link qrPlacement}, and the QR text helpers
 * {@link qrPayload} and {@link parseQrPayload}.
 *
 * @packageDocumentation
 */

/** Points per millimetre (1 point = 1/72 inch = 0.3528 mm). */
export const MM = 72 / 25.4;
/** A4 width in points (210 mm). All forms are A4. */
export const A4_WIDTH = 595.2755905511812;
/** A4 height in points (297 mm). */
export const A4_HEIGHT = 841.8897637795277;
/** Distance from the paper edge to every mark: 8 mm, safely inside what all common printers can print. */
export const PRINT_SAFE_INSET = 8 * MM;
/** Side length of a corner marker: 8 mm. */
export const MARKER_SIZE = Number(process.env.POC_MARK_MM ?? 8) * MM;
/** Side length of the QR code: 8 mm. */
export const QR_SIZE = Number(process.env.POC_QR_MM ?? 8) * MM;
/** Marker family. Must match the MarkerEncoder and ScanRectifier adapters. */
export const MARKER_DICTIONARY = "DICT_4X4_50";
/** A marker is 6 x 6 squares: 4 x 4 data squares plus a black border. */
export const MARKER_MODULES = 6;

/** The four corners: top-left, top-right, bottom-right, bottom-left. */
export type Corner = "tl" | "tr" | "br" | "bl";
/** Corners in marker-number order. */
export const CORNERS: Corner[] = [
  "tl",
  "tr",
  "br",
  "bl",
];

/** One corner marker on one page. */
export interface MarkerPlacement {
  /** Marker number (see {@link markerId}). */
  id: number;
  /** Page, 0 for the first. */
  page: number;
  /** Which corner of the page. */
  corner: Corner;
  /** Left edge of the marker, in points. */
  x: number;
  /** Bottom edge of the marker, in points. */
  y: number;
  /** Side length in points. */
  size: number;
}

/**
 * Which page and corner a marker number belongs to. The inverse of {@link markerId}.
 * @example
 * ```ts
 * markerPageCorner(6); // { page: 1, corner: "br" }
 * ```
 */
export function markerPageCorner(id: number): { page: number; corner: Corner } {
  return { page: Math.floor(id / 4), corner: CORNERS[id % 4] };
}

/**
 * The marker number for a page and corner: `4 x page + corner`
 * (top-left 0, top-right 1, bottom-right 2, bottom-left 3).
 *
 * @remarks
 * The 4x4 family has 50 numbers, enough for 12 pages; after that the numbers
 * repeat (the QR code still identifies the page).
 * @param page - Page, 0 for the first.
 * @param corner - Which corner.
 * @param maxId - Highest number in the marker family.
 */
export function markerId(page: number, corner: Corner, maxId = 49): number {
  return (4 * page + CORNERS.indexOf(corner)) % (Math.floor((maxId + 1) / 4) * 4);
}

/**
 * The four markers of a page.
 * @param page - Page, 0 for the first.
 * @param width - Page width in points.
 * @param height - Page height in points.
 * @param maxId - Highest number in the marker family.
 */
export function markerPlacements(page: number, width: number, height: number, maxId = 49): MarkerPlacement[] {
  const i = PRINT_SAFE_INSET;
  const s = MARKER_SIZE;
  const pos: Record<Corner, [number, number]> = {
    tl: [i, height - i - s],
    tr: [width - i - s, height - i - s],
    br: [width - i - s, i],
    bl: [i, i],
  };
  return CORNERS.map((corner) => ({
    id: markerId(page, corner, maxId),
    page,
    corner,
    x: pos[corner][0],
    y: pos[corner][1],
    size: s,
  }));
}

/**
 * A marker's corners in points, in the order the detector reports them:
 * top-left, top-right, bottom-right, bottom-left *as printed*.
 */
export function markerCorners(m: MarkerPlacement): [number, number][] {
  return [
    [m.x, m.y + m.size],
    [m.x + m.size, m.y + m.size],
    [m.x + m.size, m.y],
    [m.x, m.y],
  ];
}

/**
 * Where the QR code goes: centred in the top margin, 8 mm below the top edge.
 * @returns Bottom-left corner and side length, in points.
 */
export function qrPlacement(width: number, height: number): { x: number; y: number; size: number } {
  return { x: (width - QR_SIZE) / 2, y: height - PRINT_SAFE_INSET - QR_SIZE, size: QR_SIZE };
}

/**
 * The text stored in a page's QR code. Kept short and in capitals so it fits
 * the smallest QR code size (the most robust one to scan).
 * @param hash - Form version code.
 * @param page - Page, 0 for the first (written as 1, 2, ... in the code).
 * @example
 * ```ts
 * qrPayload("848631", 0); // "GH:848631:1"
 * ```
 */
export function qrPayload(hash: string, page: number): string {
  return `GH:${hash.toUpperCase()}:${page + 1}`;
}

/**
 * Reads a QR text made by {@link qrPayload}.
 * @returns Version code and page (0-based), or `null` if the text is not one of ours.
 */
export function parseQrPayload(text: string): { hash: string; page: number } | null {
  const m = /^GH:([0-9A-F]{6}):(\d+)$/.exec(text.trim());
  return m ? { hash: m[1].toLowerCase(), page: Number(m[2]) - 1 } : null;
}
