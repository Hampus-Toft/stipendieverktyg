/**
 * # Layout - Model (shared types)
 *
 * **What it is:** a library-independent description of a finished form: what to
 * draw on each page (texts, lines, boxes) and where to put each fillable field.
 *
 * **Why it exists:** it is the hand-over point between *deciding* where things go
 * (our own layout engine, `kernel/build/layoutEngine.ts`) and *drawing* them
 * (a PDF library, behind the `PdfFormRenderer` port). Because the layout is plain
 * data, the PDF library can be swapped without touching the layout rules, and
 * tests can inspect a layout without creating a PDF.
 *
 * **What you will find here:** {@link LayoutDocument}, {@link LayoutPage},
 * {@link LayoutItem} and helper types for fonts and colours.
 *
 * **Coordinates:** PDF points (1/72 inch), measured from the *bottom-left*
 * corner of the page. Text positions are the left end of the text's baseline.
 *
 * @packageDocumentation
 */

/** The three styles of the Helvetica font used on the forms. */
export type FontStyle = "regular" | "bold" | "italic";

/** A colour as red, green and blue, each from 0 to 1. */
export interface Rgb {
  /** Red, 0-1. */
  r: number;
  /** Green, 0-1. */
  g: number;
  /** Blue, 0-1. */
  b: number;
}

/** How a fillable field looks: border colour, background colour and border thickness. */
export interface FieldStyle {
  /** Border colour. */
  border: Rgb;
  /** Background colour (light blue on our forms, so fields stand out). */
  background: Rgb;
  /** In points. */
  borderWidth: number;
}

/**
 * One thing on a page. The `kind` says what it is:
 * - `text`: printed text
 * - `line`: a straight line
 * - `rect`: a rectangle, filled and/or outlined
 * - `textField`: a fillable text box
 * - `checkBox`: a fillable tick box
 * - `radio`: one button of a group where only one may be chosen
 */
export type LayoutItem =
  | { kind: "text"; x: number; y: number; text: string; font: FontStyle; size: number; color: Rgb; align: "left" | "center" | "right" }
  | { kind: "line"; x1: number; y1: number; x2: number; y2: number; color: Rgb; width: number }
  | { kind: "rect"; x: number; y: number; width: number; height: number; fill?: Rgb; stroke?: Rgb; lineWidth: number }
  | {
      kind: "textField";
      /** Field name; becomes a column in the review workbook. */
      name: string;
      x: number; y: number; width: number; height: number;
      /** Help text shown when the mouse rests on the field. */
      tooltip: string;
      fontSize: number;
      /** Maximum number of characters. */
      maxLength?: number;
      /** One character per little box (used for personal identity numbers). */
      comb: boolean;
      /** Allows several lines of text. */
      multiline: boolean;
      style: FieldStyle;
    }
  | { kind: "checkBox"; name: string; x: number; y: number; size: number; tooltip: string; style: FieldStyle }
  | { kind: "radio"; name: string; value: string; x: number; y: number; size: number; tooltip: string; style: FieldStyle };

/** Everything on one page, in drawing order. */
export interface LayoutPage {
  /** What is on the page; later items are drawn on top of earlier ones. */
  items: LayoutItem[];
}

/** A whole form, ready to be drawn. */
export interface LayoutDocument {
  /** Stored in the PDF's properties. */
  title: string;
  /** Page width in points. */
  width: number;
  /** Page height in points. */
  height: number;
  /** The pages, first to last. */
  pages: LayoutPage[];
}

/**
 * Converts a web colour such as `"#1F3A5F"` to {@link Rgb}.
 * @param hex - Six hexadecimal digits, with or without `#`.
 * @example
 * ```ts
 * hexColor("#FFFFFF"); // { r: 1, g: 1, b: 1 }
 * ```
 */
export function hexColor(hex: string): Rgb {
  const h = hex.replace("#", "");
  return {
    r: parseInt(h.slice(0, 2), 16) / 255,
    g: parseInt(h.slice(2, 4), 16) / 255,
    b: parseInt(h.slice(4, 6), 16) / 255,
  };
}
