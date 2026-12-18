/**
 * # Layout engine - Kernel logic (form building)
 *
 * **What it does:** decides where everything on a form goes: titles, labels,
 * fill-in boxes, tick boxes, tables, the signature box, page breaks, the
 * footer and the scan marks. It reads one form's rows from the definitions and
 * produces a `LayoutDocument` (what to draw, page by page) plus the exact
 * position of every field.
 *
 * **Why it is our own code and not a library:** the forms need exact control
 * over every position, because the importer later reads each answer from the
 * spot where its field sat. A general layout library would decide positions
 * for us and could move fields between versions. (It began as a port of the
 * Python prototype, which it no longer has to match; ADR 0006.)
 *
 * **How a page is filled:** a cursor `y` starts at the top margin and moves down
 * as elements are placed. When the next element does not fit above the bottom
 * margin, a new page starts. Fields that share a line (`sameLine`) are placed
 * left to right on the current "row".
 *
 * **Text roles:** every text it places also says what it is (title, section
 * heading, label, help text, running text or footer decoration) and where its
 * links are, so a renderer can write an accessible PDF without guessing.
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
  type LayoutText,
  type Rgb,
  type TextRole,
} from "../model/layout";
import {
  A4_HEIGHT,
  A4_WIDTH,
  markerPlacements,
  qrPayload,
  qrPlacement,
  type MarkerPlacement,
} from "../model/scanMarks";
import {
  LINE_ROW_TYPES,
  type FormDefinition,
  type FormDefinitions,
  type FormRow,
  type LocalText,
} from "../model/formDefinition";
import { fillText, findLinks, rowRef } from "./texts";
import { msg, type Message, type ParamValue } from "../i18n/messages";
import { roundCoordinate } from "./versionHash";
import { wrapText } from "./wrap";

/** Page width: A4, in points. */
export const PAGE_W = A4_WIDTH;
/** Page height: A4, in points. */
export const PAGE_H = A4_HEIGHT;
/** Left and right margin (points). */
const MARGIN = 50;
/** Content width between the margins. */
const CONTENT_WIDTH = PAGE_W - 2 * MARGIN;
/** Where content starts at the top of each page. */
const TOP = PAGE_H - 50;
/** Content must stay above this, to leave room for the footer. */
const BOTTOM = 62;
/** Height of a one-line text box. */
const BOX_HEIGHT = 16;
/** Vertical space between rows. */
const ROW_GAP = 7;
/**
 * Footer texts start slightly inside the margin, so they keep clear of the
 * corner markers' white margin. The footer is not a field, so moving it does
 * not change version codes.
 */
const FOOTER_INSET = MARGIN + 6;

const BLACK: Rgb = { r: 0, g: 0, b: 0 };
const WHITE: Rgb = { r: 1, g: 1, b: 1 };
const FIELD_BG = hexColor("#EEF3FB");
const BORDER = hexColor("#7A8CA8");
const GREY = hexColor("#5A6270");
const LINE = hexColor("#B0B8C8");
const SIGN_BG = hexColor("#F4F4F4");
const FIELD_STYLE: FieldStyle = { border: BORDER, background: FIELD_BG, borderWidth: 0.6 };

/** The text roles the engine uses. */
const TITLE: TextRole = { type: "heading", level: 1 };
const HEADING: TextRole = { type: "heading", level: 2 };
const PARAGRAPH: TextRole = { type: "paragraph" };
const LABEL: TextRole = { type: "label" };
const HELP: TextRole = { type: "help" };
const DECORATION: TextRole = { type: "decoration" };

/** How a text looks and whether it goes on with the text before it. Every part has a default. */
interface TextStyle {
  /** Font size in points. Default 9. */
  size?: number;
  /** Default `"regular"`. */
  font?: FontStyle;
  /** Default black. */
  color?: Rgb;
  /** Default `"left"`. */
  align?: LayoutText["align"];
  /** Next line of the same wrapped text (see {@link LayoutText.continues}). Default `false`. */
  continues?: boolean;
}

/** The style of the grey help texts. */
const HELP_STYLE = { size: 7.5, color: GREY } as const;


/** Form language. */
export type Lang = "sv" | "en";

/** Everything the layout engine produces for one form in one language. */
export interface LayoutResult {
  /** What to draw, for the `PdfFormRenderer`. */
  document: LayoutDocument;
  /** Number of pages. */
  pageCount: number;
  /** Every field in layout order, for the template index and the version code. */
  fields: FieldPlacement[];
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
  /** PoC: headings (0-based rows) left at the bottom of a page without their first rows. */
  orphans: number[];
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
  /** PoC: rows (0-based) that start a new page, found by an earlier pass. */
  breakBefore?: ReadonlySet<number>;
}

/**
 * Lays out one form in one language.
 *
 * @remarks
 * Each layout method places one kind of row at the cursor `y` and moves the
 * cursor below it. Changing any calculation that places a field changes the
 * version code of every form that uses it, so check the codes in
 * `mallar/index.json` before and after such a change.
 * Use: `new FormLayout(defs, form, "sv", metrics, encoder).build()`.
 */
export class FormLayout {
  private readonly form: FormDefinition;
  private readonly shared: Record<string, string>;
  /** Where the row being laid out is, for messages: `"ansokan row 14"`. */
  private where: ParamValue = "";
  private pages: LayoutPage[] = [{ items: [] }];
  private readonly breakBefore: ReadonlySet<number>;
  /** PoC: the page each row ended on. */
  private rowPages: number[] = [];
  private page = 0;
  private y = TOP;
  /** The line of side-by-side fields being filled (`sameLine`): its top, where the next field starts, and its lowest point. */
  private line: { top: number; x: number; bottom: number } | null = null;
  private fields: FieldPlacement[] = [];
  private radioLabels: Record<string, Record<string, string>> = {};
  private warnings: Message[] = [];
  private markers: MarkerPlacement[] = [];
  private readonly labelWidth: number;
  private readonly nWitness: number;
  private readonly nCert: number;
  private readonly totalPages?: number;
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
    private readonly defs: FormDefinitions,
    formDef: FormDefinition,
    private readonly lang: Lang,
    private readonly metrics: TextMetrics,
    private readonly markerEncoder: MarkerEncoder | null,
    opts: LayoutOptions = {},
  ) {
    this.form = formDef;
    this.shared = sharedTexts(defs, lang);
    this.totalPages = opts.totalPages;
    this.hash = opts.formHash ?? "------";
    this.scanMarks = (opts.scanMarks ?? true) && markerEncoder !== null;
    this.breakBefore = opts.breakBefore ?? new Set();
    this.labelWidth = formDef.labelWidth;
    this.nWitness = formDef.witnesses;
    this.nCert = formDef.certifiers;
  }

  // ------------------------------------------------------------------ helpers
  /** Fills `{key}` placeholders with shared texts. */
  private fill(text: string, extra?: Record<string, string>, where: ParamValue = ""): string {
    return fillText(text, this.shared, extra, where);
  }

  /** A shared text, or `""` if missing. */
  private sharedText(key: string): string {
    return this.shared[key] ?? "";
  }

  /**
   * A row's text in the current language, with placeholders filled; an empty
   * English text falls back to the Swedish one.
   * @param text - The text, or `undefined` for none.
   * @param warn - Warn when the English text is missing (done for labels, not help texts or choices).
   */
  private rowText(text: LocalText | undefined, warn = false): string {
    let value = (this.lang === "en" ? text?.en : text?.sv) ?? "";
    if (!value && this.lang === "en") {
      value = text?.sv ?? "";
      if (value && warn) this.warnings.push(msg("build-log-warning-englishTextMissing", { where: this.where }));
    }
    return this.fill(value, undefined, this.where);
  }

  /** The texts of a row's choices in the current language (see {@link rowText}). */
  private choiceTexts(row: FormRow): string[] {
    return (row.choices ?? []).map((c) => this.rowText(c));
  }

  /** Text width in points. */
  private width(text: string, size = 9, font: FontStyle = "regular"): number {
    return this.metrics.widthOf(text, font, size);
  }

  /** Wraps text to a width: as many words per line as fit (see `wrap.ts`). */
  private wrap(text: string, width: number, size = 9, font: FontStyle = "regular"): string[] {
    return wrapText(this.metrics, text, width, size, font);
  }

  /** The current page's items. */
  private get items(): LayoutItem[] {
    return this.pages[this.page].items;
  }

  /** Places a text with its role, and marks the e-mail and web addresses in it as links (empty texts are skipped). */
  private label(x: number, y: number, text: string, role: TextRole, style: TextStyle = {}) {
    if (!text) return;
    const item: LayoutText = {
      kind: "text",
      x,
      y,
      text,
      font: style.font ?? "regular",
      size: style.size ?? 9,
      color: style.color ?? BLACK,
      align: style.align ?? "left",
      role,
    };
    if (style.continues) item.continues = true;
    const links = findLinks(text);
    if (links.length) item.links = links;
    this.items.push(item);
  }

  /** Places the lines of one wrapped text, `lineHeight` apart from `y` down, as one text for screen readers. */
  private lines(x: number, y: number, lines: string[], lineHeight: number, role: TextRole, style: TextStyle = {}) {
    lines.forEach((line, i) => this.label(x, y - i * lineHeight, line, role, { ...style, continues: i > 0 }));
  }

  /** Footer: shared footer text, the version code (which the importer looks for), page number, and the scan marks. */
  private footer() {
    // The contact line is real content (it holds the e-mail address); the rest is decoration.
    this.label(PAGE_W / 2, 40, this.fill(this.sharedText("sidfot")), PARAGRAPH, { size: 7, color: GREY, align: "center" });
    this.label(FOOTER_INSET, 28, footerTag(this.form.id, this.lang, this.hash), DECORATION, { size: 6.5, color: GREY });
    const pageTxt = this.fill(this.shared.sida ?? "{n}/{total}", { n: String(this.page + 1), total: String(this.totalPages ?? "?") });
    this.label(PAGE_W - FOOTER_INSET, 28, pageTxt, DECORATION, { size: 6.5, color: GREY, align: "right" });
    if (this.scanMarks) this.drawScanMarks();
  }

  /** The four corner markers and the QR code of the current page. */
  private drawScanMarks() {
    const encoder = this.markerEncoder!;
    for (const marker of markerPlacements(this.page, PAGE_W, PAGE_H, encoder.maxId)) {
      this.drawModules(encoder.alignmentMarker(marker.id), marker.x, marker.y, marker.size);
      this.markers.push(marker);
    }
    const qr = qrPlacement(PAGE_W, PAGE_H);
    this.drawModules(encoder.qrCode(qrPayload(this.hash, this.page)), qr.x, qr.y, qr.size);
  }

  /** Draw a module matrix as black rectangles, merging horizontal runs. */
  private drawModules(modules: boolean[][], x: number, y: number, size: number) {
    const moduleCount = modules.length;
    const cell = size / moduleCount;
    // white backing so nothing underneath can interfere (PoC: plus a quiet zone around it)
    const halo = Number(process.env.POC_HALO_MM ?? 0) * 72 / 25.4;
    this.items.push({
      kind: "rect",
      x: x - halo,
      y: y - halo,
      width: size + 2 * halo,
      height: size + 2 * halo,
      fill: WHITE,
      lineWidth: 0,
    });
    modules.forEach((moduleRow, rowIndex) => {
      let column = 0;
      while (column < moduleRow.length) {
        if (!moduleRow[column]) { column++; continue; }
        const runStart = column;
        while (column < moduleRow.length && moduleRow[column]) column++;
        this.items.push({
          kind: "rect",
          x: x + runStart * cell,
          y: y + size - (rowIndex + 1) * cell,
          width: (column - runStart) * cell,
          height: cell,
          fill: process.env.POC_MARK_GREY ? { r: Number(process.env.POC_MARK_GREY), g: Number(process.env.POC_MARK_GREY), b: Number(process.env.POC_MARK_GREY) } : BLACK,
          lineWidth: 0,
        });
      }
    });
  }

  /** Finishes the current page and starts a new one. */
  private newPage() {
    this.closeLine();
    this.footer();
    this.pages.push({ items: [] });
    this.page += 1;
    this.y = TOP;
  }

  /** Starts a new page if `h` points do not fit above the bottom margin. */
  private ensureSpace(h: number) {
    if (this.y - h < BOTTOM) this.newPage();
  }

  /** Ends a line of side-by-side fields and moves the cursor below it. */
  private closeLine() {
    if (this.line) {
      this.y = this.line.bottom - ROW_GAP;
      this.line = null;
    }
  }

  /** Records a field's position, rounded to 2 decimals, for the template index and the version code. */
  private addField(name: string, kind: FieldKind, rect: [number, number, number, number], value?: string) {
    const placement: FieldPlacement = {
      name,
      kind,
      page: this.page,
      rect: rect.map(roundCoordinate) as [number, number, number, number],
    };
    if (value !== undefined) placement.value = value;
    this.fields.push(placement);
  }

  // ------------------------------------------------------------------ widgets
  /** A fillable text box. */
  private textbox(
    name: string, x: number, y: number, width: number, height: number, tooltip: string,
    opts: { maxLength?: number; comb?: boolean; multiline?: boolean; size?: number } = {},
  ) {
    const comb = !!opts.comb;
    const multiline = !!opts.multiline;
    this.items.push({
      kind: "textField",
      name,
      x,
      y,
      width: width,
      height: height,
      tooltip: tooltip || name,
      fontSize: opts.size ?? 10,
      maxLength: opts.maxLength,
      comb,
      multiline,
      style: FIELD_STYLE,
    });
    this.addField(name, comb ? "comb" : multiline ? "multiline" : "text", [
      x,
      y,
      x + width,
      y + height,
    ]);
  }

  /** A fillable 11 x 11 pt tick box. */
  private checkbox(name: string, x: number, y: number, tooltip: string) {
    this.items.push({
      kind: "checkBox",
      name,
      x,
      y,
      size: 11,
      tooltip: tooltip || name,
      style: FIELD_STYLE,
    });
    this.addField(name, "check", [
      x,
      y,
      x + 11,
      y + 11,
    ]);
  }

  /** One 11 x 11 pt button of a choose-one group. */
  private radio(name: string, value: string, x: number, y: number, tooltip: string) {
    this.items.push({
      kind: "radio",
      name,
      value,
      x,
      y,
      size: 11,
      tooltip: tooltip || name,
      style: FIELD_STYLE,
    });
    this.addField(name, "radio", [
      x,
      y,
      x + 11,
      y + 11,
    ], value);
  }

  // ------------------------------------------------------------------ row elements
  /**
   * A field row: label on the left, then the field, then an optional help text.
   * Handles every type in `LINE_ROW_TYPES`, alone or sharing a line with the previous row.
   */
  private rowElement(row: FormRow, sameLine: boolean, lastInLine: boolean) {
    const rowType = row.type;
    const key = row.key ?? "";
    const labelText = this.rowText(row.text, true);
    let hint = this.rowText(row.help);
    if (rowType === "date" && !hint) hint = this.fill(this.sharedText("datumhjalp"));
    const right = MARGIN + CONTENT_WIDTH;

    // 1. The label: after the previous field on a shared line, or in the label column of a new line.
    let x: number;
    let top: number;
    let labelBottom: number;
    if (sameLine && this.line) {
      x = this.line.x + 12;
      top = this.line.top;
      if (labelText) {
        this.label(x, top - 11.5, labelText, LABEL);
        x += this.width(labelText) + 6;
      }
      labelBottom = top - BOX_HEIGHT;
    } else {
      this.closeLine();
      const labelLines = rowType !== "checkbox" ? this.wrap(labelText, this.labelWidth - 10) : [];
      const estimatedHeight = Math.max(BOX_HEIGHT, labelLines.length * 10.5) + (hint ? 11 : 0);
      this.ensureSpace(estimatedHeight + ROW_GAP);
      top = this.y;
      this.lines(MARGIN, top - 11.5, labelLines, 10.5, LABEL);
      labelBottom = top - Math.max(BOX_HEIGHT, labelLines.length * 10.5 + 2);
      x = rowType === "checkbox" ? MARGIN : MARGIN + this.labelWidth;
      this.line = { top, x, bottom: labelBottom };
    }

    // 2. The field itself, starting at x.
    const boxY = top - BOX_HEIGHT;
    const boxX = x;
    const tooltip = hint && labelText ? `${labelText} – ${hint}` : labelText || hint;
    const available = right - x;
    let endX: number;
    let bottom: number;

    if (rowType === "checkbox") {
      this.checkbox(key, x, boxY + 2.5, tooltip);
      const lines = this.wrap(labelText, right - x - 16, 9);
      this.lines(x + 16, top - 11, lines, 10.5, LABEL);
      endX = x + 16 + Math.max(...lines.map((l) => this.width(l)));
      bottom = top - Math.max(BOX_HEIGHT, lines.length * 10.5 + 3);
    } else if (rowType === "choice") {
      const options = this.choiceTexts(row);
      const choices = row.choices ?? [];
      const labels: Record<string, string> = {};
      for (const choice of choices) labels[choice.key] = choice.sv;
      this.radioLabels[key] = labels;
      for (let i = 0; i < choices.length; i++) {
        const option = options[i];
        this.radio(key, choices[i].key, x, boxY + 2.5, `${labelText}: ${option}`);
        this.label(x + 15, boxY + 4.5, option, LABEL);
        x += 15 + this.width(option) + 14;
      }
      endX = x - 14;
      bottom = boxY;
    } else {
      let maxLength: number | undefined = row.maxLength || undefined;
      let boxWidth: number;
      if (rowType === "digits") boxWidth = (maxLength ?? 0) * 13.5;
      else if (rowType === "date") { boxWidth = 72; maxLength = 10; }
      else if (rowType === "amount") boxWidth = 100;
      else if (row.width) boxWidth = (row.width / 100) * (CONTENT_WIDTH - this.labelWidth);
      else boxWidth = available;
      const unit = rowType === "amount" ? this.fill(this.shared.kr ?? "kr") : "";
      const unitWidth = unit ? this.width(unit) + 4 : 0;
      boxWidth = Math.max(24, Math.min(boxWidth, available - unitWidth));
      this.textbox(key, x, boxY, boxWidth, BOX_HEIGHT, tooltip, { maxLength, comb: rowType === "digits" });
      endX = x + boxWidth;
      if (unit) {
        this.label(endX + 4, boxY + 4.5, unit, LABEL);
        endX += unitWidth;
      }
      bottom = boxY;
    }

    // 3. The help text: beside the field if it fits on the line, otherwise below it.
    if (hint && rowType !== "checkbox") {
      const hintWidth = this.width(hint, 7.5);
      if (lastInLine && endX + 8 + hintWidth <= right) {
        this.label(endX + 8, boxY + 4.5, hint, HELP, HELP_STYLE);
        endX += 8 + hintWidth;
      } else {
        const start = boxX;
        const width = lastInLine ? right - start : Math.max(endX - start, 60);
        const lines = this.wrap(hint, width, 7.5);
        this.lines(start, boxY - 9, lines, 9, HELP, HELP_STYLE);
        bottom = Math.min(bottom, boxY - 4 - lines.length * 9);
      }
    }
    this.line!.x = endX;
    this.line!.bottom = Math.min(this.line!.bottom, bottom, labelBottom);
  }

  // ------------------------------------------------------------------ block elements
  /** A section heading with a thin line above it. */
  private heading(row: FormRow) {
    this.closeLine();
    this.ensureSpace(60);
    if (this.y < TOP - 1) this.y -= 8;
    this.items.push({
      kind: "line",
      x1: MARGIN,
      y1: this.y,
      x2: PAGE_W - MARGIN,
      y2: this.y,
      color: LINE,
      width: 0.5,
    });
    this.y -= 15;
    this.label(MARGIN, this.y, this.rowText(row.text, true), HEADING, { size: 10.5, font: "bold" });
    this.y -= 11;
  }

  /** PoC: an image from the definitions. */
  private imageItem(key: string, x: number, yTop: number, widthPt: number, opacity: number, decorative: boolean): number {
    const image = (this.defs.images ?? []).find((i) => i.key === key);
    if (!image) return 0;
    const h = widthPt * image.pixelHeight / image.pixelWidth;
    const item: LayoutItem = { kind: "image", dataUrl: image.dataUrl, x, y: yTop - h, width: widthPt, height: h, opacity };
    if (!decorative) item.alt = this.rowText(image.alt);
    this.items.push(item);
    return h;
  }

  /** Running text across the full width (`role` says whether it is a paragraph, a label or a help text). */
  private paragraph(text: string, role: TextRole = PARAGRAPH, size = 9, font: FontStyle = "regular", color: Rgb = BLACK) {
    this.closeLine();
    const lineHeight = size * 1.3;
    const startPage = this.page;
    this.wrap(text, CONTENT_WIDTH, size, font).forEach((line, i) => {
      this.ensureSpace(lineHeight);
      // a line that a page break moved to the next page starts a new text there
      this.label(MARGIN, this.y - size, line, role, {
        size,
        font,
        color,
        continues: i > 0 && this.page === startPage,
      });
      this.y -= lineHeight;
    });
    this.y -= 5;
  }

  /** A label and a large multi-line text box (`lines` lines high, 3 if not given). */
  private multiline(row: FormRow) {
    this.closeLine();
    const key = row.key ?? "";
    const labelText = this.rowText(row.text, true);
    const hint = this.rowText(row.help);
    const lineCount = row.lines ?? 3;
    const height = lineCount * 11 + 6;
    const labelLines = this.wrap(labelText, CONTENT_WIDTH);
    this.ensureSpace(labelLines.length * 10.5 + height + 4);
    labelLines.forEach((line, i) => {
      this.label(MARGIN, this.y - 9, line, LABEL, { continues: i > 0 });
      this.y -= 10.5;
    });
    this.y -= 3;
    this.textbox(key, MARGIN, this.y - height, CONTENT_WIDTH, height, `${labelText} ${hint}`.trim(), { multiline: true, size: 9 });
    this.y -= height + 3;
    if (hint) this.paragraph(hint, HELP, 7.5, "regular", GREY);
    else this.y -= ROW_GAP;
  }

  /** Tick boxes in columns (`columns`, 2 if not given), continuing on the next page if needed. */
  private checklist(row: FormRow, items: [string, string][]) {
    this.closeLine();
    const labelText = this.rowText(row.text, true);
    if (labelText) this.paragraph(labelText, LABEL);
    const columns = Math.max(1, row.columns ?? 2);
    const perColumn = Math.ceil(items.length / columns);
    const columnWidth = CONTENT_WIDTH / columns;
    const pitch = 15;
    this.ensureSpace(Math.min(perColumn, 6) * pitch);
    let startY = this.y;
    items.forEach(([name, text], i) => {
      const column = Math.floor(i / perColumn);
      const rowIndex = i % perColumn;
      let y = startY - rowIndex * pitch;
      if (y - pitch < BOTTOM) {
        this.newPage();
        startY = this.y + rowIndex * pitch;
        y = this.y;
      }
      const x = MARGIN + column * columnWidth;
      this.checkbox(name, x, y - 12, text);
      let size = 8.5;
      while (this.width(text, size) > columnWidth - 22 && size > 6.5) size -= 0.5;
      this.label(x + 16, y - 10, text, LABEL, { size });
    });
    this.y = startY - perColumn * pitch - 4;
  }

  /** Bold headings above side-by-side fields. */
  private columnHeadings(row: FormRow) {
    this.closeLine();
    const headings = this.choiceTexts(row);
    const widths = row.columnWidths ?? [];
    this.ensureSpace(40);
    let x = MARGIN + this.labelWidth;
    const columnWidths = widths.length ? widths : headings.map(() => 100 / Math.max(headings.length, 1));
    const count = Math.min(headings.length, columnWidths.length);
    for (let i = 0; i < count; i++) {
      this.label(x, this.y - 9, headings[i], LABEL, { size: 8.5, font: "bold" });
      x += (columnWidths[i] / 100) * (CONTENT_WIDTH - this.labelWidth) + 12;
    }
    this.y -= 14;
  }

  /** A table of text boxes: `lines` rows (3 if not given) x one column per choice. */
  private table(row: FormRow) {
    this.closeLine();
    const key = row.key ?? "";
    const labelText = this.rowText(row.text, true);
    const headings = this.choiceTexts(row);
    const subKeys = (row.choices ?? []).map((c) => c.key);
    const given = row.columnWidths ?? [];
    const widths = given.length ? given : subKeys.map(() => 100 / subKeys.length);
    const rowCount = row.lines ?? 3;
    if (labelText) this.paragraph(labelText, LABEL);
    const gap = 6;
    const usable = CONTENT_WIDTH - gap * (subKeys.length - 1);
    this.ensureSpace(14 + rowCount * 21);
    let x = MARGIN;
    for (let i = 0; i < Math.min(headings.length, widths.length); i++) {
      this.label(x, this.y - 9, headings[i], LABEL, { size: 8 });
      x += (widths[i] / 100) * usable + gap;
    }
    this.y -= 14;
    const columnCount = Math.min(subKeys.length, headings.length, widths.length);
    for (let i = 1; i <= rowCount; i++) {
      this.ensureSpace(21);
      let cellX = MARGIN;
      for (let column = 0; column < columnCount; column++) {
        const cellWidth = (widths[column] / 100) * usable;
        const name = `${key}_${i}_${subKeys[column]}`;
        this.textbox(name, cellX, this.y - BOX_HEIGHT, cellWidth, BOX_HEIGHT, `${headings[column]} (${i})`, { size: 9 });
        cellX += cellWidth + gap;
      }
      this.y -= BOX_HEIGHT + 5;
    }
    this.y -= ROW_GAP;
  }

  /** The grey box explaining who must sign with eduSign. */
  private signature() {
    this.closeLine();
    const roles = [this.fill(this.sharedText("roll_sokande"))];
    if (this.nWitness) roles.push(this.fill(this.sharedText("roll_vittnen"), { antal: String(this.nWitness) }));
    if (this.nCert) roles.push(this.fill(this.sharedText("roll_intygare")));
    let text = this.fill(this.sharedText("signaturtext"));
    if (this.nWitness && this.shared.signaturtext_vittnen) text += " " + this.fill(this.shared.signaturtext_vittnen);
    const body = this.wrap(text, CONTENT_WIDTH - 20, 8.5);
    const who = `${this.fill(this.sharedText("signeras_av"))} ${roles.join(", ")}`;
    const height = 18 + body.length * 11 + 16;
    this.ensureSpace(height + 8);
    this.items.push({
      kind: "rect",
      x: MARGIN,
      y: this.y - height,
      width: CONTENT_WIDTH,
      height: height,
      fill: SIGN_BG,
      stroke: BORDER,
      lineWidth: 0.5,
    });
    let y = this.y - 14;
    this.label(MARGIN + 10, y, this.fill(this.sharedText("signatur_rubrik")), HEADING, { size: 9.5, font: "bold" });
    body.forEach((line, i) => {
      y -= 11;
      this.label(MARGIN + 10, y, line, PARAGRAPH, { size: 8.5, continues: i > 0 });
    });
    y -= 14;
    this.label(MARGIN + 10, y, who, PARAGRAPH, { size: 8.5, font: "bold" });
    this.y -= height + 10;
  }

  /** One name + contact line per witness, plus instructions. */
  private witnesses(row: FormRow) {
    this.closeLine();
    const text = this.rowText(row.text, true);
    const lines = this.wrap(text, CONTENT_WIDTH, 9);
    const instructions = this.wrap(this.fill(this.sharedText("vittnesinstruktion")), CONTENT_WIDTH, 7.5);
    const height = lines.length * 11.7 + 6 + this.nWitness * (BOX_HEIGHT + ROW_GAP) + instructions.length * 9.5 + 6;
    this.ensureSpace(height);
    lines.forEach((line, i) => {
      this.label(MARGIN, this.y - 9, line, PARAGRAPH, { continues: i > 0 });
      this.y -= 11.7;
    });
    this.y -= 6;
    const nameLabel = this.fill(this.sharedText("vittne_namn"));
    const contactLabel = this.fill(this.sharedText("vittne_kontakt"));
    const witnessLabelWidth = 80; // witness rows ignore the form's label width
    for (let i = 1; i <= this.nWitness; i++) {
      const who = this.fill(this.sharedText("vittne"), { n: String(i) });
      const top = this.y;
      this.label(MARGIN, top - 11.5, who, LABEL, { font: "bold" });
      let x = MARGIN + witnessLabelWidth;
      this.label(x, top - 11.5, nameLabel, LABEL);
      x += this.width(nameLabel) + 6;
      const nameWidth = (CONTENT_WIDTH - witnessLabelWidth) * 0.55 - this.width(nameLabel) - 6;
      this.textbox(`vittne${i}_namn`, x, top - BOX_HEIGHT, nameWidth, BOX_HEIGHT, `${who}: ${nameLabel}`);
      x += nameWidth + 12;
      this.label(x, top - 11.5, contactLabel, LABEL);
      x += this.width(contactLabel) + 6;
      this.textbox(`vittne${i}_kontakt`, x, top - BOX_HEIGHT, MARGIN + CONTENT_WIDTH - x, BOX_HEIGHT, `${who}: ${contactLabel}`);
      this.y -= BOX_HEIGHT + ROW_GAP;
    }
    instructions.forEach((line, i) => {
      this.label(MARGIN, this.y - 7.5, line, HELP, { ...HELP_STYLE, continues: i > 0 });
      this.y -= 9.5;
    });
    this.y -= 6;
  }

  // ------------------------------------------------------------------ driver
  /** The form's title in the current language (English falls back to Swedish). */
  private titleText(): string {
    const title = this.form.title;
    return this.lang === "sv" ? title.sv : title.en || title.sv;
  }

  /** Title and subtitle at the top of the first page. */
  private title() {
    const header = this.form.header;
    const center = this.form.titleAlign === "center";
    if (header) {
      const w = header.width * 72 / 25.4;
      // stay below the QR code
      const top = this.y + 2;
      let h = 0;
      if (header.align === "left") {
        h = this.imageItem(header.image, MARGIN, top, w, 1, false);
        const tx = MARGIN + w + 14;
        this.label(tx, top - h / 2 - 2, this.fill(this.titleText()), TITLE, { size: 16, font: "bold" });
        this.label(tx, top - h / 2 - 16, this.fill(this.sharedText("undertitel")), PARAGRAPH, { size: 8.5, color: GREY });
        this.y = top - h - 10;
        return;
      }
      if (header.align === "both") {
        h = this.imageItem(header.image, MARGIN, top, w, 1, false);
        this.imageItem(header.image, PAGE_W - MARGIN - w, top, w, 1, true);
        // title sits between the two images
        this.label(PAGE_W / 2, top - h / 2 - 2, this.fill(this.titleText()), TITLE, { size: 16, font: "bold", align: "center" });
        this.label(PAGE_W / 2, top - h / 2 - 16, this.fill(this.sharedText("undertitel")), PARAGRAPH, { size: 8.5, color: GREY, align: "center" });
        this.y = top - h - 10;
        return;
      }
      const x = header.align === "center" ? (PAGE_W - w) / 2 : header.align === "right" ? PAGE_W - MARGIN - w : MARGIN;
      h = this.imageItem(header.image, x, top, w, 1, false);
      this.y = top - h - 8;
    }
    const x = center ? PAGE_W / 2 : MARGIN;
    const align = center ? "center" : "left";
    this.label(x, this.y - 16, this.fill(this.titleText()), TITLE, { size: 16, font: "bold", align });
    this.y -= 31;
    this.label(x, this.y, this.fill(this.sharedText("undertitel")), PARAGRAPH, { size: 8.5, color: GREY, align });
    this.y -= 14;
  }

  /**
   * Lays out the whole form.
   * @returns The layout, the field positions and related facts.
   * @throws `DefinitionError` for unknown placeholders in the texts.
   */
  build(): LayoutResult {
    this.title();
    const rows = this.form.rows;
    rows.forEach((row, i) => {
      this.where = rowRef(this.form.id, i + 1);
      const next = rows[i + 1];
      const sameLine = !!row.sameLine;
      const lastInLine = !(next?.sameLine && LINE_ROW_TYPES.has(next.type));
      if (this.breakBefore.has(i) && this.y < TOP - 1) this.newPage();
      if (LINE_ROW_TYPES.has(row.type)) this.rowElement(row, sameLine, lastInLine);
      else if (row.type === "heading") this.heading(row);
      else if (row.type === "paragraph") this.paragraph(this.rowText(row.text, true));
      else if (row.type === "boldText") this.paragraph(this.rowText(row.text, true), PARAGRAPH, 9, "bold");
      else if (row.type === "smallText") this.paragraph(this.rowText(row.text, true), PARAGRAPH, 7.5, "regular", GREY);
      else if (row.type === "multiline") this.multiline(row);
      else if (row.type === "checklist") {
        const texts = this.choiceTexts(row);
        const items: [string, string][] = (row.choices ?? []).map((c, index) => [`${row.key}_${c.key}`, texts[index]]);
        this.checklist(row, items);
      } else if (row.type === "scholarshipList") {
        const items: [string, string][] = this.defs.scholarships
          .map((s): [string, string] => [`stip_${s.key}`, this.lang === "en" ? s.en : s.sv])
          .filter(([, name]) => name);
        this.checklist(row, items);
      } else if (row.type === "columnHeadings") this.columnHeadings(row);
      else if (row.type === "table") this.table(row);
      else if (row.type === "signature") this.signature();
      else if (row.type === "witnesses") this.witnesses(row);
      else if (row.type === "space") {
        this.closeLine();
        this.y -= row.height ?? 10;
      } else if (row.type === "pageBreak") this.newPage();
      this.rowPages[i] = this.page;
    });
    // PoC: a heading is orphaned when its third row (or its last, in a shorter section) is on a later page
    const orphans: number[] = [];
    rows.forEach((row, i) => {
      if (row.type !== "heading") return;
      let seen = 0;
      let last = i;
      for (let j = i + 1; j < rows.length && rows[j].type !== "heading" && rows[j].type !== "pageBreak"; j++) {
        if (rows[j].sameLine) continue;
        last = j;
        if (++seen === 3) break;
      }
      if (this.rowPages[last] !== this.rowPages[i] && process.env.POC_KEEP !== "0") orphans.push(i);
    });
    this.closeLine();
    this.footer();
    const raw = this.form.watermark as unknown;
    const marks = (Array.isArray(raw) ? raw : raw ? [raw] : []) as NonNullable<FormDefinition["watermark"]>[];
    for (let p = 0; p < this.pages.length; p++) {
      const saved = this.page;
      this.page = p;
      const before = this.items.length;
      for (const mark of marks) {
        const w = mark.width * 72 / 25.4;
        const image = (this.defs.images ?? []).find((i) => i.key === mark.image);
        const h = image ? w * image.pixelHeight / image.pixelWidth : 0;
        if (mark.corner) {
          // only `visible` (0-1) of the image shows; the rest bleeds off the page
          const v = mark.visible ?? 0.5;
          const x = mark.corner.endsWith("r") ? PAGE_W - v * w : -(1 - v) * w;
          const yTop = mark.corner.startsWith("t") ? PAGE_H + (1 - v) * h : v * h;
          this.imageItem(mark.image, x, yTop, w, mark.opacity, true);
        } else this.imageItem(mark.image, (PAGE_W - w) / 2, (PAGE_H + h) / 2, w, mark.opacity, true);
      }
      const added = this.items.splice(before);
      this.items.unshift(...added);
      this.page = saved;
    }
    return {
      document: {
        title: this.fill(this.titleText()),
        lang: this.lang,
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
      orphans,
    };
  }
}

/**
 * The shared texts in one language, keyed by name. An empty English text
 * falls back to the Swedish one.
 * @param defs - The definitions.
 * @param lang - The language.
 * @returns Name to text, ready for `{name}` placeholders.
 */
export function sharedTexts(defs: FormDefinitions, lang: Lang): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of defs.sharedTexts) out[t.key] = lang === "en" ? t.en || t.sv : t.sv;
  return out;
}
