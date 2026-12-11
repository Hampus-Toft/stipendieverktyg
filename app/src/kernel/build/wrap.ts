/**
 * # Word wrap - Kernel logic (form building)
 *
 * **What it does:** splits text into lines that fit a given width.
 *
 * **Why it exists:** labels and help texts must wrap at exactly the same places
 * as in the original Python tool. Otherwise everything below a wrapped line
 * moves, and with it the form's version code. The rule copied here is
 * reportlab's `simpleSplit`: put words on a line until the next one does not
 * fit. A single word wider than the line still gets a line of its own.
 *
 * **What you will find here:** {@link wrapText}.
 *
 * @packageDocumentation
 */
import type { FontStyle } from "../model/layout";
import type { TextMetrics } from "../ports";

/**
 * Wraps text to a width.
 * @param metrics - How to measure text.
 * @param text - The text; each `\n` starts a new paragraph.
 * @param width - Available width in points.
 * @param size - Font size in points.
 * @param font - Font style.
 * @returns The lines. An empty paragraph gives one empty line.
 */
export function wrapText(metrics: TextMetrics, text: string, width: number, size: number, font: FontStyle): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const lines = splitParagraph(metrics, para, width, size, font);
    out.push(...(lines.length ? lines : [""]));
  }
  return out;
}

/** Greedy wrapping of one paragraph (no line breaks inside). */
function splitParagraph(metrics: TextMetrics, text: string, maxWidth: number, size: number, font: FontStyle): string[] {
  const sw = (s: string) => metrics.widthOf(s, font, size);
  const space = sw(" ");
  const lines: string[] = [];
  let current: string[] = [];
  let w = -space;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const lw = sw(word);
    if (w + space + lw <= maxWidth || current.length === 0) {
      current.push(word);
      w = w + space + lw;
    } else {
      lines.push(current.join(" "));
      current = [word];
      w = lw;
    }
  }
  if (current.length) lines.push(current.join(" "));
  return lines;
}
