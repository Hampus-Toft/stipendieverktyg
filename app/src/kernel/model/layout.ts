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
 * {@link LayoutItem}, {@link TextRole}, {@link TextLink} and helper types for
 * fonts and colours.
 *
 * **Roles:** every text says what it is ({@link TextRole}), decided by the layout
 * engine. A renderer that writes an accessible (tagged) PDF turns the roles into
 * headings, paragraphs and links, so a screen reader knows what it reads. The
 * renderer never guesses a role from font size.
 *
 * **Coordinates:** PDF points (1/72 inch), measured from the *bottom-left*
 * corner of the page. Text positions are the left end of the text's baseline.
 *
 * @packageDocumentation
 */

/** The three font styles used on the forms. */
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
 * What a printed text is, so a screen reader can announce it:
 * - `heading`: the form's title (level 1) or a section heading (level 2)
 * - `paragraph`: running text, such as instructions or the contact line
 * - `label`: says what a field next to it asks for (also column headings and choice names)
 * - `help`: a hint about how to fill in a field (the small grey text)
 * - `decoration`: page furniture a reader may skip, such as the version code and page number
 */
export type TextRole =
  | { type: "heading"; level: 1 | 2 }
  | { type: "paragraph" }
  | { type: "label" }
  | { type: "help" }
  | { type: "decoration" };

/**
 * A part of a printed text that is a link, such as the e-mail address in the
 * footer. A tagged PDF makes it a link a reader can tab to and open.
 */
export interface TextLink {
  /** Index of the link's first character in the text. */
  start: number;
  /** Index just after the link's last character. */
  end: number;
  /** Where the link goes, such as `mailto:stipendier@ghnation.se` or `https://ghnation.se`. */
  target: string;
}

/** A printed text: one line, drawn in one font, size and colour. */
export interface LayoutText {
  /** Always `"text"`. */
  kind: "text";
  /** Where `align` anchors the text, in points. */
  x: number;
  /** Baseline, in points from the bottom of the page. */
  y: number;
  /** The text itself (one line, already wrapped). */
  text: string;
  /** Font style. */
  font: FontStyle;
  /** Font size in points. */
  size: number;
  /** Text colour. */
  color: Rgb;
  /** Whether `x` is the left end, the middle or the right end of the text. */
  align: "left" | "center" | "right";
  /** What the text is (heading, label, help text and so on). */
  role: TextRole;
  /**
   * `true` when this line goes on with the text of the text item just before it,
   * as the next line of a wrapped paragraph, label or help text. A tagged PDF
   * keeps such lines in one element, so a screen reader reads them as one text.
   */
  continues?: boolean;
  /** Parts of the text that are links, in order. Missing when there are none. */
  links?: TextLink[];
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
  | LayoutText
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
  | { kind: "image"; dataUrl: string; x: number; y: number; width: number; height: number; opacity: number; alt?: string }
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
  /** Language of the form's text, as a BCP 47 code such as `sv` or `en` (screen readers pick their voice from it). */
  lang: string;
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
