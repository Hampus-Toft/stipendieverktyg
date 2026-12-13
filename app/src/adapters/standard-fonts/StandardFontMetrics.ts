/**
 * # StandardFontMetrics - Adapter for the `TextMetrics` port
 *
 * **Library:** `@pdf-lib/standard-fonts` (MIT). This is the font-metrics data
 * package that pdf-lib itself uses.
 *
 * **What it does:** tells the layout engine how wide text is in Helvetica.
 *
 * **Why measured this way:** pdf-lib's own width function adds *kerning*
 * (spacing between some letter pairs), but pdf-lib's drawing does not. Measuring
 * with kerning would make boxes and labels overlap, shift fields and change
 * version codes. This adapter reads the plain character widths instead.
 *
 * **What you will find here:** {@link StandardFontMetrics}.
 *
 * @packageDocumentation
 */
import { Encodings, Font, FontNames } from "@pdf-lib/standard-fonts";
import type { TextMetrics } from "../../kernel/ports";
import type { FontStyle } from "../../kernel/model/layout";

/**
 * Text widths for the Helvetica family built into every PDF reader.
 *
 * @remarks
 * Uses Adobe's published character widths (no kerning), the same numbers the
 * PDF viewer uses to draw the standard fonts. Characters the standard fonts cannot draw (outside
 * the Western European character set) are measured as `?`, which is what the
 * renderer draws in their place.
 */
export class StandardFontMetrics implements TextMetrics {
  private readonly fonts: Record<FontStyle, Font> = {
    regular: Font.load(FontNames.Helvetica),
    bold: Font.load(FontNames.HelveticaBold),
    italic: Font.load(FontNames.HelveticaOblique),
  };
  private readonly cache = new Map<string, number>();

  widthOf(text: string, font: FontStyle, size: number): number {
    const key = `${font}\u0000${text}`;
    let units = this.cache.get(key);
    if (units === undefined) {
      units = 0;
      const f = this.fonts[font];
      for (const ch of text) {
        const cp = ch.codePointAt(0)!;
        const glyph = Encodings.WinAnsi.canEncodeUnicodeCodePoint(cp)
          ? Encodings.WinAnsi.encodeUnicodeCodePoint(cp).name
          : "question";
        units += (f.getWidthOfGlyph(glyph) as number | undefined) ?? 0;
      }
      this.cache.set(key, units);
    }
    return (units * size) / 1000;
  }
}
