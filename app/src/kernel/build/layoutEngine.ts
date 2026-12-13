/**
 * # Layout engine - Kernel logic (form building)
 *
 * **What it does:** decides where everything on a form goes: titles, labels,
 * fill-in boxes, tick boxes, tables, the signature box, page breaks, the
 * footer and the scan marks. It reads one form's rows from the definitions and
 * produces a `LayoutDocument` (what to draw, page by page) plus the exact
 * position of every field.
 *
 * **Why it is our own code and not a library:** it was ported line by line from
 * the `Layout` class of the original Python tool (built on reportlab), whose
 * positions it had to match. That compatibility was dropped (ADR 0006); the
 * code still follows the Python original until it is simplified (#64).
 *
 * **How a page is filled:** a cursor `y` starts at the top margin and moves down
 * as elements are placed. When the next element does not fit above the bottom
 * margin, a new page starts. Fields that share a line (`samma_rad`) are placed
 * left to right on the current "row".
 *
 * **What you will find here:** page constants, {@link FormLayout} (the engine),
 * and the {@link LayoutResult} it returns.
 *
 * @packageDocumentation
 */
import type { MarkerEncoder, TextMetrics } from "../ports";
import { footerTag, type FieldKind, type FieldPlacement } from "../model/template";
import {
  hexColor,
  type FieldStyle,
  type FontStyle,
  type LayoutDocument,
  type LayoutItem,
  type LayoutPage,
  type Rgb,
} from "../model/layout";
import {
  A4_HEIGHT,
  A4_WIDTH,
  markerPlacements,
  qrPayload,
  qrPlacement,
  type MarkerPlacement,
} from "../model/scanMarks";
import type { Definitions, FormDef, Row } from "./definitions";
import {
  fillText,
  num,
  rowRef,
  split,
} from "./texts";
import { msg, type Message, type ParamValue } from "../i18n/messages";
import { ROW_TYPES } from "./validate";
import {
  pyAdd,
  pyFloat,
  pyInt,
  pyMax,
  pyMin,
  pyRound2,
  type PyNum,
} from "./versionHash";
import { wrapText } from "./wrap";

/** Page width: A4, in points. */
export const PAGE_W = A4_WIDTH;
/** Page height: A4, in points. */
export const PAGE_H = A4_HEIGHT;
/** Left and right margin (points). */
const M = 50;
/** Content width between the margins. */
const CW = PAGE_W - 2 * M;
/** Where content starts at the top of each page. */
const TOP = PAGE_H - 50;
/** Content must stay above this, to leave room for the footer. */
const BOTTOM = 62;
/** Height of a one-line text box. */
const BOX_H = 16;
/** Vertical space between rows. */
const GAP = 7;
/**
 * Footer texts start slightly inside the margin, so they keep clear of the
 * corner markers' white margin. (The Python tool used the margin itself; the
 * footer does not affect version codes.)
 */
const FOOTER_INSET = M + 6;

const BLACK: Rgb = { r: 0, g: 0, b: 0 };
const WHITE: Rgb = { r: 1, g: 1, b: 1 };
const FIELD_BG = hexColor("#EEF3FB");
const BORDER = hexColor("#7A8CA8");
const GREY = hexColor("#5A6270");
const LINE = hexColor("#B0B8C8");
const SIGN_BG = hexColor("#F4F4F4");
const FIELD_STYLE: FieldStyle = { border: BORDER, background: FIELD_BG, borderWidth: 0.6 };

/** Workbook columns per language: main text, choices, help text. */
const LANG_COLS = {
  sv: ["svenska", "val_svenska", "hjälp_svenska"],
  en: ["english", "val_english", "hjälp_english"],
} as const;

/** Form language. */
export type Lang = "sv" | "en";

/** A placed field, plus which of its coordinates the Python tool held as whole numbers (needed for the version code). */
export interface PlacedField {
  /** Where the field is, as stored in the template index. */
  placement: FieldPlacement;
  /** For each of left, bottom, right, top: `true` if the Python tool held it as a whole number. */
  intMask: [boolean, boolean, boolean, boolean];
}

/** Everything the layout engine produces for one form in one language. */
export interface LayoutResult {
  /** What to draw, for the `PdfFormRenderer`. */
  document: LayoutDocument;
  /** Number of pages. */
  pageCount: number;
  /** Every field in layout order, for the template index and the version code. */
  fields: PlacedField[];
  /** Radio group -> value -> Swedish label (shown in the review workbook). */
  radioLabels: Record<string, Record<string, string>>;
  /** Non-fatal notes, e.g. "English text missing, Swedish used". */
  warnings: Message[];
  /** Number of witnesses who must sign. */
  nWitness: number;
  /** Number of certifiers who must sign. */
  nCert: number;
  /** Every scan marker drawn (empty when scan marks are off). */
  markers: MarkerPlacement[];
}

/** Settings for one layout pass. */
export interface LayoutOptions {
  /**
   * Total number of pages, for the "page 1 of 3" footer. Unknown on the first
   * pass; the builder lays out each form twice.
   */
  totalPages?: number;
  /** Version code to print in the footer and the QR code (known after the first pass). */
  formHash?: string;
  /** Print the scan marks for paper copies. Default `true`. */
  scanMarks?: boolean;
}

/**
 * Lays out one form in one language.
 *
 * @remarks
 * A port of the Python `Layout` class, kept deliberately close to it (same
 * method names, same order of calculations) so that both produce identical
 * field positions. Use: `new FormLayout(defs, form, "sv", metrics, encoder).build()`.
 */
export class FormLayout {
  private readonly form: FormDef;
  private readonly shared: Record<string, string>;
  private pages: LayoutPage[] = [{ items: [] }];
  private page = 0;
  private y = TOP;
  private row: { top: number; x: number; bottom: number } | null = null;
  private fields: PlacedField[] = [];
  private radioLabels: Record<string, Record<string, string>> = {};
  private warnings: Message[] = [];
  private markers: MarkerPlacement[] = [];
  private readonly lw: number;
  private readonly lwInt: boolean;
  private readonly nWitness: number;
  private readonly nCert: number;
  private readonly total?: number;
  private readonly hash: string;
  private readonly scanMarks: boolean;

  /**
   * @param defs - All definitions (for shared texts and the scholarship list).
   * @param formDef - The form to lay out.
   * @param lang - Language.
   * @param metrics - How to measure text.
   * @param markerEncoder - Makes the scan marks; `null` for no marks.
   * @param opts - Page count, version code and scan-mark switch.
   */
  constructor(
    private readonly defs: Definitions,
    formDef: FormDef,
    private readonly lang: Lang,
    private readonly metrics: TextMetrics,
    private readonly markerEncoder: MarkerEncoder | null,
    opts: LayoutOptions = {},
  ) {
    this.form = formDef;
    this.shared = defs.gem[lang];
    this.total = opts.totalPages;
    this.hash = opts.formHash ?? "------";
    this.scanMarks = (opts.scanMarks ?? true) && markerEncoder !== null;
    const meta = formDef.meta;
    this.lwInt = !meta.etikettbredd; // Python: default 150 is an int, a given value is a float
    this.lw = num(meta.etikettbredd, 150, "Blanketter/etikettbredd");
    this.nWitness = Math.trunc(num(meta.vittnen, 0, "Blanketter/vittnen"));
    this.nCert = Math.trunc(num(meta.intygare, 0, "Blanketter/intygare"));
  }

  // ------------------------------------------------------------------ helpers
  /** Fills `{key}` placeholders with shared texts. */
  private t(text: string, extra?: Record<string, string>, where: ParamValue = ""): string {
    return fillText(text, this.shared, extra, where);
  }

  /** A shared text, or `""` if missing. */
  private g(key: string): string {
    return this.shared[key] ?? "";
  }

  /** Row text in the current language (0 = main, 1 = val, 2 = help text); falls back to Swedish. */
  private txt(r: Row, colKind: 0 | 1 | 2 = 0): string {
    const svCol = LANG_COLS.sv[colKind];
    const enCol = LANG_COLS.en[colKind];
    let s = r[this.lang === "en" ? enCol : svCol] ?? "";
    if (!s && this.lang === "en") {
      s = r[svCol] ?? "";
      if (s && colKind === 0) this.warnings.push(msg("build-log-warning-englishTextMissing", { where: rowRef(this.form.id, r._rad) }));
    }
    return this.t(s, undefined, rowRef(this.form.id, r._rad));
  }

  /** Text width in points. */
  private width(text: string, size = 9, font: FontStyle = "regular"): number {
    return this.metrics.widthOf(text, font, size);
  }

  /** Wraps text to a width (same rule as reportlab). */
  private wrap(text: string, width: number, size = 9, font: FontStyle = "regular"): string[] {
    return wrapText(this.metrics, text, width, size, font);
  }

  /** The current page's items. */
  private get items(): LayoutItem[] {
    return this.pages[this.page].items;
  }

  /** Places a text (empty texts are skipped). */
  private label(x: number, y: number, text: string, size = 9, font: FontStyle = "regular", color: Rgb = BLACK, align: "left" | "center" | "right" = "left") {
    if (!text) return;
    this.items.push({
      kind: "text",
      x,
      y,
      text,
      font,
      size,
      color,
      align,
    });
  }

  /** Footer: shared footer text, the version code (which the importer looks for), page number, and the scan marks. */
  private footer() {
    this.label(PAGE_W / 2, 40, this.t(this.g("sidfot")), 7, "regular", GREY, "center");
    this.label(FOOTER_INSET, 28, footerTag(this.form.id, this.lang, this.hash), 6.5, "regular", GREY);
    const pageTxt = this.t(this.shared.sida ?? "{n}/{total}", { n: String(this.page + 1), total: String(this.total ?? "?") });
    this.label(PAGE_W - FOOTER_INSET, 28, pageTxt, 6.5, "regular", GREY, "right");
    if (this.scanMarks) this.drawScanMarks();
  }

  /** The four corner markers and the QR code of the current page. */
  private drawScanMarks() {
    const enc = this.markerEncoder!;
    for (const m of markerPlacements(this.page, PAGE_W, PAGE_H, enc.maxId)) {
      this.drawModules(enc.alignmentMarker(m.id), m.x, m.y, m.size);
      this.markers.push(m);
    }
    const qr = qrPlacement(PAGE_W, PAGE_H);
    this.drawModules(enc.qrCode(qrPayload(this.hash, this.page)), qr.x, qr.y, qr.size);
  }

  /** Draw a module matrix as black rectangles, merging horizontal runs. */
  private drawModules(modules: boolean[][], x: number, y: number, size: number) {
    const n = modules.length;
    const cell = size / n;
    // white backing so nothing underneath can interfere
    this.items.push({
      kind: "rect",
      x,
      y,
      width: size,
      height: size,
      fill: WHITE,
      lineWidth: 0,
    });
    modules.forEach((row, r) => {
      let c = 0;
      while (c < row.length) {
        if (!row[c]) { c++; continue; }
        const start = c;
        while (c < row.length && row[c]) c++;
        this.items.push({
          kind: "rect",
          x: x + start * cell,
          y: y + size - (r + 1) * cell,
          width: (c - start) * cell,
          height: cell,
          fill: BLACK,
          lineWidth: 0,
        });
      }
    });
  }

  /** Finishes the current page and starts a new one. */
  private newPage() {
    this.closeRow();
    this.footer();
    this.pages.push({ items: [] });
    this.page += 1;
    this.y = TOP;
  }

  /** Starts a new page if `h` points do not fit above the bottom margin. */
  private ensure(h: number) {
    if (this.y - h < BOTTOM) this.newPage();
  }

  /** Ends a line of side-by-side fields and moves the cursor below it. */
  private closeRow() {
    if (this.row) {
      this.y = this.row.bottom - GAP;
      this.row = null;
    }
  }

  /** Records a field's position (rounded like the Python tool) for the template index. */
  private addField(name: string, kind: FieldKind, rect: PyNum[], value?: string) {
    const r = rect.map((n) => pyRound2(n.v)) as [number, number, number, number];
    const placement: FieldPlacement = {
      name,
      kind,
      page: this.page,
      rect: r,
    };
    if (value !== undefined) placement.value = value;
    this.fields.push({ placement, intMask: rect.map((n) => n.int) as PlacedField["intMask"] });
  }

  // ------------------------------------------------------------------ widgets
  /** A fillable text box. `x` and `w` carry Python number kinds for the version code. */
  private textbox(
    name: string, x: PyNum, y: number, w: PyNum, h: number, tip: string,
    opts: { maxLength?: number; comb?: boolean; multiline?: boolean; size?: number } = {},
  ) {
    const comb = !!opts.comb;
    const multiline = !!opts.multiline;
    this.items.push({
      kind: "textField",
      name,
      x: x.v,
      y,
      width: w.v,
      height: h,
      tooltip: tip || name,
      fontSize: opts.size ?? 10,
      maxLength: opts.maxLength,
      comb,
      multiline,
      style: FIELD_STYLE,
    });
    this.addField(name, comb ? "comb" : multiline ? "multiline" : "text", [
      x,
      pyFloat(y),
      pyAdd(x, w),
      pyFloat(y + h),
    ]);
  }

  /** A fillable 11 x 11 pt tick box. */
  private checkbox(name: string, x: PyNum, y: number, tip: string) {
    this.items.push({
      kind: "checkBox",
      name,
      x: x.v,
      y,
      size: 11,
      tooltip: tip || name,
      style: FIELD_STYLE,
    });
    this.addField(name, "check", [
      x,
      pyFloat(y),
      pyAdd(x, pyInt(11)),
      pyFloat(y + 11),
    ]);
  }

  /** One 11 x 11 pt button of a choose-one group. */
  private radio(name: string, value: string, x: PyNum, y: number, tip: string) {
    this.items.push({
      kind: "radio",
      name,
      value,
      x: x.v,
      y,
      size: 11,
      tooltip: tip || name,
      style: FIELD_STYLE,
    });
    this.addField(name, "radio", [
      x,
      pyFloat(y),
      pyAdd(x, pyInt(11)),
      pyFloat(y + 11),
    ], value);
  }

  // ------------------------------------------------------------------ row elements
  /**
   * A field row: label on the left, then the field, then an optional help text.
   * Handles every type in `ROW_TYPES`, alone or sharing a line with the previous row.
   */
  private rowElement(r: Row, sameRow: boolean, lastInRow: boolean) {
    const typ = r.typ;
    const key = r.nyckel ?? "";
    const where = rowRef(this.form.id, r._rad);
    const lab = this.txt(r);
    let hint = this.txt(r, 2);
    if (typ === "datum" && !hint) hint = this.t(this.g("datumhjalp"));
    const right = M + CW;

    let x: PyNum;
    let yTop: number;
    let labelBottom: number;
    if (sameRow && this.row) {
      x = pyFloat(this.row.x + 12);
      yTop = this.row.top;
      if (lab) {
        this.label(x.v, yTop - 11.5, lab);
        x = pyFloat(x.v + this.width(lab) + 6);
      }
      labelBottom = yTop - BOX_H;
    } else {
      this.closeRow();
      const labLines = typ !== "kryss" ? this.wrap(lab, this.lw - 10) : [];
      const hEst = Math.max(BOX_H, labLines.length * 10.5) + (hint ? 11 : 0);
      this.ensure(hEst + GAP);
      yTop = this.y;
      labLines.forEach((line, i) => this.label(M, yTop - 11.5 - i * 10.5, line));
      labelBottom = yTop - Math.max(BOX_H, labLines.length * 10.5 + 2);
      x = typ === "kryss" ? pyInt(M) : { v: M + this.lw, int: this.lwInt };
      this.row = { top: yTop, x: x.v, bottom: labelBottom };
    }

    const boxY = yTop - BOX_H;
    const boxX = x.v;
    const tip = hint && lab ? `${lab} – ${hint}` : lab || hint;
    const avail = right - x.v;
    let endX: number;
    let bottom: number;

    if (typ === "kryss") {
      this.checkbox(key, x, boxY + 2.5, tip);
      const lines = this.wrap(lab, right - x.v - 16, 9);
      lines.forEach((line, i) => this.label(x.v + 16, yTop - 11 - i * 10.5, line));
      endX = x.v + 16 + Math.max(...lines.map((l) => this.width(l)));
      bottom = yTop - Math.max(BOX_H, lines.length * 10.5 + 3);
    } else if (typ === "val") {
      const opts = split(this.txt(r, 1));
      const keys = split(r.delnycklar);
      const svOpts = split(r.val_svenska);
      const labels: Record<string, string> = {};
      keys.forEach((k, i) => { if (i < svOpts.length) labels[k] = svOpts[i]; });
      this.radioLabels[key] = labels;
      const n = Math.min(keys.length, opts.length);
      for (let i = 0; i < n; i++) {
        const o = opts[i];
        this.radio(key, keys[i], x, boxY + 2.5, `${lab}: ${o}`);
        this.label(x.v + 15, boxY + 4.5, o);
        x = pyFloat(x.v + 15 + this.width(o) + 14);
      }
      endX = x.v - 14;
      bottom = boxY;
    } else {
      let maxlen: number | undefined = Math.trunc(num(r.max_tecken, 0, where)) || undefined;
      let w: PyNum;
      if (typ === "siffror") w = pyFloat((maxlen ?? 0) * 13.5);
      else if (typ === "datum") { w = pyInt(72); maxlen = 10; }
      else if (typ === "belopp") w = pyInt(100);
      else if (r.bredd) w = pyFloat((num(r.bredd, undefined, where) / 100) * (CW - this.lw));
      else w = pyFloat(avail);
      const unit = typ === "belopp" ? this.t(this.shared.kr ?? "kr") : "";
      const unitW = unit ? this.width(unit) + 4 : 0;
      w = pyMax(pyInt(24), pyMin(w, pyFloat(avail - unitW)));
      this.textbox(key, x, boxY, w, BOX_H, tip, { maxLength: maxlen, comb: typ === "siffror" });
      endX = x.v + w.v;
      if (unit) {
        this.label(endX + 4, boxY + 4.5, unit);
        endX += unitW;
      }
      bottom = boxY;
    }

    if (hint && typ !== "kryss") {
      const hw = this.width(hint, 7.5);
      if (lastInRow && endX + 8 + hw <= right) {
        this.label(endX + 8, boxY + 4.5, hint, 7.5, "regular", GREY);
        endX += 8 + hw;
      } else {
        const start = boxX;
        const width = lastInRow ? right - start : Math.max(endX - start, 60);
        const lines = this.wrap(hint, width, 7.5);
        lines.forEach((line, i) => this.label(start, boxY - 9 - i * 9, line, 7.5, "regular", GREY));
        bottom = Math.min(bottom, boxY - 4 - lines.length * 9);
      }
    }
    this.row!.x = endX;
    this.row!.bottom = Math.min(this.row!.bottom, bottom, labelBottom);
  }

  // ------------------------------------------------------------------ block elements
  /** A section heading with a thin line above it. */
  private heading(r: Row) {
    this.closeRow();
    this.ensure(60);
    if (this.y < TOP - 1) this.y -= 8;
    this.items.push({
      kind: "line",
      x1: M,
      y1: this.y,
      x2: PAGE_W - M,
      y2: this.y,
      color: LINE,
      width: 0.5,
    });
    this.y -= 15;
    this.label(M, this.y, this.txt(r), 10.5, "bold");
    this.y -= 11;
  }

  /** Running text across the full width. */
  private paragraph(text: string, size = 9, font: FontStyle = "regular", color: Rgb = BLACK, lead?: number) {
    this.closeRow();
    const ld = lead || size * 1.3;
    for (const line of this.wrap(text, CW, size, font)) {
      this.ensure(ld);
      this.label(M, this.y - size, line, size, font, color);
      this.y -= ld;
    }
    this.y -= 5;
  }

  /** A label and a large multi-line text box (`rader` lines high). */
  private multiline(r: Row) {
    this.closeRow();
    const key = r.nyckel;
    const lab = this.txt(r);
    const hint = this.txt(r, 2);
    const n = Math.trunc(num(r.rader, 3, rowRef(this.form.id, r._rad)));
    const h = n * 11 + 6;
    const labLines = this.wrap(lab, CW);
    this.ensure(labLines.length * 10.5 + h + 4);
    for (const line of labLines) {
      this.label(M, this.y - 9, line);
      this.y -= 10.5;
    }
    this.y -= 3;
    this.textbox(key, pyInt(M), this.y - h, pyFloat(CW), h, `${lab} ${hint}`.trim(), { multiline: true, size: 9 });
    this.y -= h + 3;
    if (hint) this.paragraph(hint, 7.5, "regular", GREY);
    else this.y -= GAP;
  }

  /** Tick boxes in columns (`kolumner`), continuing on the next page if needed. */
  private checklist(r: Row, items: [string, string][]) {
    this.closeRow();
    const lab = this.txt(r);
    if (lab) this.paragraph(lab);
    const cols = Math.max(1, Math.trunc(num(r.kolumner, 2, rowRef(this.form.id, r._rad))));
    const perCol = Math.ceil(items.length / cols);
    const colW = CW / cols;
    const pitch = 15;
    this.ensure(Math.min(perCol, 6) * pitch);
    let startY = this.y;
    items.forEach(([name, text], i) => {
      const col = Math.floor(i / perCol);
      const rowi = i % perCol;
      let y = startY - rowi * pitch;
      if (y - pitch < BOTTOM) {
        this.newPage();
        startY = this.y + rowi * pitch;
        y = this.y;
      }
      const x = M + col * colW;
      this.checkbox(name, pyFloat(x), y - 12, text);
      let size = 8.5;
      while (this.width(text, size) > colW - 22 && size > 6.5) size -= 0.5;
      this.label(x + 16, y - 10, text, size);
    });
    this.y = startY - perCol * pitch - 4;
  }

  /** Bold headings above side-by-side fields. */
  private columnHeadings(r: Row) {
    this.closeRow();
    const heads = split(this.txt(r, 1));
    const widths = split(r.bredd).map((b) => num(b, undefined, rowRef(this.form.id, r._rad)));
    this.ensure(40);
    let x = M + this.lw;
    const ws = widths.length ? widths : heads.map(() => 100 / Math.max(heads.length, 1));
    const n = Math.min(heads.length, ws.length);
    for (let i = 0; i < n; i++) {
      this.label(x, this.y - 9, heads[i], 8.5, "bold");
      x += (ws[i] / 100) * (CW - this.lw) + 12;
    }
    this.y -= 14;
  }

  /** A table of text boxes: `rader` rows x one column per `delnycklar` entry. */
  private table(r: Row) {
    this.closeRow();
    const where = rowRef(this.form.id, r._rad);
    const key = r.nyckel;
    const lab = this.txt(r);
    const heads = split(this.txt(r, 1));
    const subs = split(r.delnycklar);
    const given = split(r.bredd).map((b) => num(b, undefined, where));
    const widths = given.length ? given : subs.map(() => 100 / subs.length);
    const n = Math.trunc(num(r.rader, 3, where));
    if (lab) this.paragraph(lab);
    const gap = 6;
    const usable = CW - gap * (subs.length - 1);
    this.ensure(14 + n * 21);
    let x = M;
    for (let i = 0; i < Math.min(heads.length, widths.length); i++) {
      this.label(x, this.y - 9, heads[i], 8);
      x += (widths[i] / 100) * usable + gap;
    }
    this.y -= 14;
    const cols = Math.min(subs.length, heads.length, widths.length);
    for (let i = 1; i <= n; i++) {
      this.ensure(21);
      let cx: PyNum = pyInt(M);
      for (let c = 0; c < cols; c++) {
        const ww = (widths[c] / 100) * usable;
        this.textbox(`${key}_${i}_${subs[c]}`, cx, this.y - BOX_H, pyFloat(ww), BOX_H, `${heads[c]} (${i})`, { size: 9 });
        cx = pyFloat(cx.v + ww + gap);
      }
      this.y -= BOX_H + 5;
    }
    this.y -= GAP;
  }

  /** The grey box explaining who must sign with eduSign. */
  private signature() {
    this.closeRow();
    const roles = [this.t(this.g("roll_sokande"))];
    if (this.nWitness) roles.push(this.t(this.g("roll_vittnen"), { antal: String(this.nWitness) }));
    if (this.nCert) roles.push(this.t(this.g("roll_intygare")));
    let text = this.t(this.g("signaturtext"));
    if (this.nWitness && this.shared.signaturtext_vittnen) text += " " + this.t(this.shared.signaturtext_vittnen);
    const body = this.wrap(text, CW - 20, 8.5);
    const who = `${this.t(this.g("signeras_av"))} ${roles.join(", ")}`;
    const h = 18 + body.length * 11 + 16;
    this.ensure(h + 8);
    this.items.push({
      kind: "rect",
      x: M,
      y: this.y - h,
      width: CW,
      height: h,
      fill: SIGN_BG,
      stroke: BORDER,
      lineWidth: 0.5,
    });
    let y = this.y - 14;
    this.label(M + 10, y, this.t(this.g("signatur_rubrik")), 9.5, "bold");
    for (const line of body) {
      y -= 11;
      this.label(M + 10, y, line, 8.5);
    }
    y -= 14;
    this.label(M + 10, y, who, 8.5, "bold");
    this.y -= h + 10;
  }

  /** One name + contact line per witness, plus instructions. */
  private witnesses(r: Row) {
    this.closeRow();
    const text = this.txt(r);
    const lines = this.wrap(text, CW, 9);
    const instr = this.wrap(this.t(this.g("vittnesinstruktion")), CW, 7.5);
    const h = lines.length * 11.7 + 6 + this.nWitness * (BOX_H + GAP) + instr.length * 9.5 + 6;
    this.ensure(h);
    for (const line of lines) {
      this.label(M, this.y - 9, line, 9);
      this.y -= 11.7;
    }
    this.y -= 6;
    const nameL = this.t(this.g("vittne_namn"));
    const mailL = this.t(this.g("vittne_kontakt"));
    const lw = 80; // witness rows ignore the form's label width
    for (let i = 1; i <= this.nWitness; i++) {
      const who = this.t(this.g("vittne"), { n: String(i) });
      const yTop = this.y;
      this.label(M, yTop - 11.5, who, 9, "bold");
      let x = M + lw;
      this.label(x, yTop - 11.5, nameL);
      x += this.width(nameL) + 6;
      const w = (CW - lw) * 0.55 - this.width(nameL) - 6;
      this.textbox(`vittne${i}_namn`, pyFloat(x), yTop - BOX_H, pyFloat(w), BOX_H, `${who}: ${nameL}`);
      x += w + 12;
      this.label(x, yTop - 11.5, mailL);
      x += this.width(mailL) + 6;
      this.textbox(`vittne${i}_kontakt`, pyFloat(x), yTop - BOX_H, pyFloat(M + CW - x), BOX_H, `${who}: ${mailL}`);
      this.y -= BOX_H + GAP;
    }
    for (const line of instr) {
      this.label(M, this.y - 7.5, line, 7.5, "regular", GREY);
      this.y -= 9.5;
    }
    this.y -= 6;
  }

  // ------------------------------------------------------------------ driver
  /** The form's title in the current language (English falls back to Swedish). */
  private titleText(): string {
    const m = this.form.meta;
    return this.lang === "sv" ? m.titel_svenska : m.titel_english || m.titel_svenska;
  }

  /** Title and subtitle at the top of the first page. */
  private title() {
    this.label(M, this.y - 16, this.t(this.titleText()), 16, "bold");
    this.y -= 31;
    this.label(M, this.y, this.t(this.g("undertitel")), 8.5, "regular", GREY);
    this.y -= 14;
  }

  /**
   * Lays out the whole form.
   * @returns The layout, the field positions and related facts.
   * @throws `DefinitionError` for unknown placeholders or bad numbers in the rows.
   */
  build(): LayoutResult {
    this.title();
    const rows = this.form.rows.filter((r) => !(r.typ ?? "").startsWith("#"));
    rows.forEach((r, i) => {
      const typ = r.typ ?? "";
      const nxt: Row = rows[i + 1] ?? {};
      const same = !!r.samma_rad;
      const last = !(nxt.samma_rad && ROW_TYPES.has(nxt.typ ?? ""));
      if (ROW_TYPES.has(typ)) this.rowElement(r, same, last);
      else if (typ === "rubrik") this.heading(r);
      else if (typ === "text") this.paragraph(this.txt(r));
      else if (typ === "fet text") this.paragraph(this.txt(r), 9, "bold");
      else if (typ === "liten text") this.paragraph(this.txt(r), 7.5, "regular", GREY);
      else if (typ === "flerrad") this.multiline(r);
      else if (typ === "krysslista") {
        const keys = split(r.delnycklar);
        const opts = split(this.txt(r, 1));
        const items: [string, string][] = [];
        for (let k = 0; k < Math.min(keys.length, opts.length); k++) items.push([`${r.nyckel}_${keys[k]}`, opts[k]]);
        this.checklist(r, items);
      } else if (typ === "stipendielista") {
        const col = this.lang === "en" ? "english" : "svenska";
        const items: [string, string][] = this.defs.stip.filter((s) => s[col]).map((s) => [`stip_${s.nyckel}`, s[col]]);
        this.checklist(r, items);
      } else if (typ === "kolumnrubriker") this.columnHeadings(r);
      else if (typ === "tabell") this.table(r);
      else if (typ === "signatur") this.signature();
      else if (typ === "vittnen") this.witnesses(r);
      else if (typ === "mellanrum") {
        this.closeRow();
        this.y -= num(r.rader, 10);
      } else if (typ === "sidbrytning") this.newPage();
    });
    this.closeRow();
    this.footer();
    return {
      document: {
        title: this.t(this.titleText()),
        width: PAGE_W,
        height: PAGE_H,
        pages: this.pages,
      },
      pageCount: this.page + 1,
      fields: this.fields,
      radioLabels: this.radioLabels,
      warnings: this.warnings,
      nWitness: this.nWitness,
      nCert: this.nCert,
      markers: this.markers,
    };
  }
}
