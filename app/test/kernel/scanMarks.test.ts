/**
 * # Scan mark placement - Test
 *
 * **What it checks:** on every page of every real form, in both languages:
 * 1. the marks lie inside the area every common printer can print (at least
 *    6.35 mm from the paper edge; they are placed at 8 mm)
 * 2. no mark, including its white margin, overlaps anything on the form
 * 3. every page has four markers with numbers unique to that page
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { convertWorkbook } from "../../src/kernel/build/convertWorkbook";
import { FormLayout, PAGE_H, PAGE_W } from "../../src/kernel/build/layoutEngine";
import { validateForm } from "../../src/kernel/build/validate";
import type { LayoutItem } from "../../src/kernel/model/layout";
import type { TextMetrics } from "../../src/kernel/ports";
import {
  MARKER_SIZE,
  MM,
  PRINT_SAFE_INSET,
  QR_SIZE,
  markerPlacements,
  qrPlacement,
} from "../../src/kernel/model/scanMarks";
import { createNodeBuildPorts } from "../../src/composition/node";

type Box = { x0: number; y0: number; x1: number; y1: number };
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const grow = (b: Box, d: number): Box => ({
  x0: b.x0 - d,
  y0: b.y0 - d,
  x1: b.x1 + d,
  y1: b.y1 + d,
});

/** Worst common non-printable margin (1/4 inch, many inkjets and older lasers). */
const WORST_PRINTER_MARGIN = 6.35 * MM;

async function allLayouts() {
  const ports = await createNodeBuildPorts();
  const bytes = new Uint8Array(await readFile(join(__dirname, "..", "fixtures", "blankettdefinitioner.xlsx")));
  const defs = convertWorkbook(await ports.spreadsheet.readSheets(bytes));
  defs.forms.forEach((f) => expect(validateForm(f, defs.scholarships)).toEqual([]));
  return defs.forms.flatMap((form) =>
    (["sv", "en"] as const).map((lang) => ({
      name: `${form.id}-${lang}`,
      result: new FormLayout(defs, form, lang, ports.metrics, ports.markers, { totalPages: 9, formHash: "abcdef" }).build(),
    })),
  );
}

function itemBox(it: LayoutItem, metrics: TextMetrics): Box | null {
  switch (it.kind) {
    case "text": {
      const w = metrics.widthOf(it.text, it.font, it.size);
      const x0 = it.align === "center" ? it.x - w / 2 : it.align === "right" ? it.x - w : it.x;
      return {
        x0,
        y0: it.y - 0.25 * it.size,
        x1: x0 + w,
        y1: it.y + 0.8 * it.size,
      };
    }
    case "line":
      return {
        x0: Math.min(it.x1, it.x2),
        y0: Math.min(it.y1, it.y2) - it.width,
        x1: Math.max(it.x1, it.x2),
        y1: Math.max(it.y1, it.y2) + it.width,
      };
    case "rect":
      return {
        x0: it.x,
        y0: it.y,
        x1: it.x + it.width,
        y1: it.y + it.height,
      };
    case "textField":
      return {
        x0: it.x,
        y0: it.y,
        x1: it.x + it.width,
        y1: it.y + it.height,
      };
    case "checkBox":
    case "radio":
      return {
        x0: it.x,
        y0: it.y,
        x1: it.x + it.size,
        y1: it.y + it.size,
      };
  }
}

describe("scan marks", () => {
  it("lie inside the printable area of every common printer", () => {
    expect(PRINT_SAFE_INSET).toBeGreaterThan(WORST_PRINTER_MARGIN);
    for (const m of markerPlacements(0, PAGE_W, PAGE_H)) {
      expect(m.x).toBeGreaterThanOrEqual(PRINT_SAFE_INSET - 1e-9);
      expect(m.y).toBeGreaterThanOrEqual(PRINT_SAFE_INSET - 1e-9);
      expect(PAGE_W - (m.x + m.size)).toBeGreaterThanOrEqual(PRINT_SAFE_INSET - 1e-9);
      expect(PAGE_H - (m.y + m.size)).toBeGreaterThanOrEqual(PRINT_SAFE_INSET - 1e-9);
    }
    const q = qrPlacement(PAGE_W, PAGE_H);
    expect(PAGE_H - (q.y + q.size)).toBeGreaterThanOrEqual(PRINT_SAFE_INSET - 1e-9);
  });

  it("never overlap form content, including a white quiet zone around each mark", async () => {
    const metrics = (await createNodeBuildPorts()).metrics;
    const marks: Box[] = [
      ...markerPlacements(0, PAGE_W, PAGE_H).map((m) => grow({
        x0: m.x,
        y0: m.y,
        x1: m.x + m.size,
        y1: m.y + m.size,
      }, MARKER_SIZE / 6)),
      (() => { const q = qrPlacement(PAGE_W, PAGE_H); return grow({
        x0: q.x,
        y0: q.y,
        x1: q.x + q.size,
        y1: q.y + q.size,
      }, 2 * (QR_SIZE / 21)); })(),
    ];
    const clashes: string[] = [];
    for (const { name, result } of await allLayouts()) {
      result.document.pages.forEach((page, p) => {
        // the marks themselves are drawn as rects inside their own boxes; skip those
        for (const it of page.items) {
          const b = itemBox(it, metrics);
          if (!b) continue;
          const isMark = it.kind === "rect" && marks.some((m) => b.x0 >= m.x0 && b.x1 <= m.x1 && b.y0 >= m.y0 && b.y1 <= m.y1);
          if (isMark) continue;
          if (marks.some((m) => overlaps(m, b))) clashes.push(`${name} p${p + 1}: ${it.kind} ${"text" in it ? it.text : "name" in it ? it.name : ""}`);
        }
      });
    }
    expect(clashes).toEqual([]);
  });

  it("are drawn on every page with page-specific ids", async () => {
    for (const { name, result } of await allLayouts()) {
      expect(result.markers.length, name).toBe(4 * result.pageCount);
      expect(new Set(result.markers.map((m) => m.id)).size, name).toBe(4 * result.pageCount);
    }
  });
});
