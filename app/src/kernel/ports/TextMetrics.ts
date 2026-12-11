/**
 * # TextMetrics - Port (interface)
 *
 * **What it does:** tells how wide a piece of text will be when printed in a
 * given font and size.
 *
 * **Why it is a port:** the layout engine has to know text widths to place
 * labels and fill-in boxes next to each other and to wrap long lines. Widths
 * come from font files, which belong to the PDF side of the program. This port
 * lets the layout engine ask without depending on any font or PDF library.
 *
 * **What you will find here:** the {@link TextMetrics} interface.
 *
 * **Implemented by:** `adapters/standard-fonts/StandardFontMetrics.ts`
 * (the Helvetica font family that every PDF reader has built in).
 *
 * @packageDocumentation
 */
import type { FontStyle } from "../model/layout";

/**
 * Measures text.
 *
 * @remarks
 * Must agree exactly with the font that `PdfFormRenderer` draws with, otherwise
 * boxes and labels end up overlapping. Widths are measured *without kerning*
 * (small spacing adjustments between letter pairs), because the renderer does
 * not apply kerning either. This also matches the original Python tool, which
 * keeps field positions, and with them the form version ids, identical.
 */
export interface TextMetrics {
  /**
   * Width of `text` when drawn.
   * @param text - The text to measure.
   * @param font - Regular, bold or italic.
   * @param size - Font size in points (1 point = 1/72 inch).
   * @returns The width in points.
   * @example
   * ```ts
   * metrics.widthOf("Namn", "regular", 10); // 26.67
   * ```
   */
  widthOf(text: string, font: FontStyle, size: number): number;
}
