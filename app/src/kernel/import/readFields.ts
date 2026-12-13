/**
 * # Reading answers - Kernel logic (importing)
 *
 * **What it does:** gets the answers out of a submitted form. A form can arrive
 * in three states, and each needs a different method:
 * 1. **Still fillable** (not signed yet): the answers are stored in the fields;
 *    read them directly ({@link readLiveValues}).
 * 2. **Flattened** (signed with eduSign): eduSign turns every field into plain
 *    printed text and drawings. Text answers are found by collecting the text
 *    that sits inside each field's box ({@link textInRect}). Ticks are found by
 *    drawing the page as a picture and measuring how dark the middle of each tick
 *    box is ({@link inkRatio}).
 * 3. **Paper** (scanned or photographed): straightened first (see `scans.ts`),
 *    then ticks are read the same way as in 2.
 *
 * **Why it is our own code:** which box belongs to which question comes from our
 * own template index. Libraries only supply the raw text positions and pixels.
 *
 * **What you will find here:** the functions above, {@link applyTick},
 * {@link readFlattenedValues}, and the constants {@link RENDER_SCALE} and
 * {@link INK_THRESHOLD}.
 *
 * @packageDocumentation
 */
import type { GrayImage, LiveFieldValue, TextRun } from "../ports";
import type { FieldPlacement, TemplateEntry } from "../model/template";

/** Pages are drawn at 3 pixels per point (216 dots per inch) when looking for ticks. */
export const RENDER_SCALE = 3;
/** A tick box counts as ticked when more than 6 % of its middle area is dark. */
export const INK_THRESHOLD = 0.06;
/** Text reaching more than 0.8 pt past a box edge counts as overflowing. */
const EDGE = 0.8;
/** Text starting up to 2 pt outside a box still belongs to it. */
const TOL = 2;

/** A form's answers: field name -> answer text (`"X"` for a ticked box, `""` for empty). */
export type Values = Record<string, string>;

/** `true` if at least one field still holds an answer, i.e. the form was not flattened. */
export function hasLiveValues(fields: LiveFieldValue[]): boolean {
  return fields.some(
    (f) => f.type !== "signature" && f.value !== null && f.value !== "" && !(f.type === "button" && f.value === "Off"),
  );
}

/**
 * Answers of a form that is still fillable.
 * @param fields - The fields as read by a `PdfFormFieldReader`.
 * @param entry - The form version (for the labels of choose-one groups).
 * @returns Text as typed; ticked boxes as `"X"`; choose-one groups as their Swedish label.
 */
export function readLiveValues(fields: LiveFieldValue[], entry: TemplateEntry): Values {
  const labels = entry.radio_labels ?? {};
  const vals: Values = {};
  for (const f of fields) {
    if (f.type === "signature") continue;
    let v = f.value ?? "";
    if (f.type === "button") {
      const key = v.replace(/^\/+/, "");
      if (key === "" || key === "Off") v = "";
      else if (labels[f.name]) v = labels[f.name][key] ?? key;
      else v = "X";
    }
    vals[f.name] = v;
  }
  return vals;
}

/**
 * The text printed inside a field's box on a flattened form.
 * @param runs - All text on the page.
 * @param f - The field.
 * @returns The text (lines joined with a line break for multi-line fields,
 *   spaces removed for one-character-per-box fields) and whether some of it
 *   runs past the box edge. Text past the edge is invisible on paper but still
 *   in the file, so it is included in full.
 */
export function textInRect(runs: TextRun[], f: FieldPlacement): { text: string; overflow: boolean } {
  const [
    x0,
    y0,
    x1,
    y1,
  ] = f.rect;
  const inside = runs.filter((r) => r.x >= x0 - TOL && r.x <= x1 + TOL && r.y >= y0 - TOL && r.y <= y1 + TOL);
  const overflow = inside.some((r) => r.text.trim() !== "" && (r.x + r.width > x1 + EDGE || r.x < x0 - EDGE));
  const lines = new Map<number, TextRun[]>();
  for (const r of inside) {
    const k = Math.round(r.y);
    if (!lines.has(k)) lines.set(k, []);
    lines.get(k)!.push(r);
  }
  const rows = [...lines.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([, rs]) => rs.sort((a, b) => a.x - b.x).map((r) => r.text).join("").trim())
    .filter(Boolean);
  let text = rows.join(f.kind === "multiline" ? "\n" : " ");
  if (f.kind === "comb") text = text.replace(/\s+/g, "");
  return { text, overflow };
}

/**
 * How dark the middle of a box is: the share of pixels darker than 110 (of 255)
 * in the box's middle half (the border is left out).
 * @param img - The page as a picture.
 * @param rect - The box in points.
 * @param pageHeight - Page height in points (pictures count from the top, PDF from the bottom).
 * @param scale - Pixels per point of `img`.
 * @returns A number from 0 (white) to 1 (black).
 */
export function inkRatio(img: GrayImage, rect: [number, number, number, number], pageHeight: number, scale = RENDER_SCALE): number {
  const [
    x0,
    y0,
    x1,
    y1,
  ] = rect;
  const dx = (x1 - x0) * 0.25;
  const dy = (y1 - y0) * 0.25;
  const left = Math.max(0, Math.trunc((x0 + dx) * scale));
  const top = Math.max(0, Math.trunc((pageHeight - y1 + dy) * scale));
  const right = Math.min(img.width, Math.trunc((x1 - dx) * scale));
  const bottom = Math.min(img.height, Math.trunc((pageHeight - y0 - dy) * scale));
  let dark = 0;
  let total = 0;
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      total++;
      if (img.pixels[y * img.width + x] < 110) dark++;
    }
  }
  return dark / Math.max(total, 1);
}

/**
 * Records whether a tick box or choose-one button is ticked.
 * Ticked boxes become `"X"`. For choose-one groups the chosen button's Swedish
 * label is stored; if several are ticked, they are joined with `" + "` so a
 * reviewer notices.
 */
export function applyTick(values: Values, f: FieldPlacement, ticked: boolean, entry: TemplateEntry) {
  if (f.kind === "check") {
    values[f.name] = ticked ? "X" : "";
  } else if (ticked) {
    const label = entry.radio_labels?.[f.name]?.[f.value ?? ""] ?? f.value ?? "";
    const prev = values[f.name];
    values[f.name] = prev ? `${prev} + ${label}` : label;
  } else if (!(f.name in values)) {
    values[f.name] = "";
  }
}

/** One page of a flattened form, as needed by {@link readFlattenedValues}. */
export interface FlattenedPage {
  /** All text on the page, with positions. */
  runs: TextRun[];
  /** Page height in points. */
  height: number;
  /** Rendered lazily, only when the page has tick fields. */
  render: () => Promise<GrayImage>;
}

/**
 * Answers of a flattened (signed) form.
 * @param pages - The form's pages: their text, height, and a way to draw them.
 * @param entry - The form version, giving every field's box.
 * @returns The answers, and the names of fields whose text overflowed its box.
 */
export async function readFlattenedValues(pages: FlattenedPage[], entry: TemplateEntry): Promise<{ values: Values; overflow: string[] }> {
  const values: Values = {};
  const overflow: string[] = [];
  const images = new Map<number, GrayImage>();
  for (const f of entry.fields) {
    const page = pages[f.page];
    if (!page) continue;
    if (f.kind === "text" || f.kind === "comb" || f.kind === "multiline") {
      const r = textInRect(page.runs, f);
      values[f.name] = r.text;
      if (r.overflow) overflow.push(f.name);
    } else {
      if (!images.has(f.page)) images.set(f.page, await page.render());
      applyTick(values, f, inkRatio(images.get(f.page)!, f.rect, page.height) > INK_THRESHOLD, entry);
    }
  }
  return { values, overflow };
}
