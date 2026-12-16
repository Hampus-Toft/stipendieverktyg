/**
 * # Port contracts - Test definitions
 *
 * **What it is:** for every port, a set of checks that *any* adapter must pass to
 * be a drop-in replacement. The checks use real sample files.
 *
 * **How to use it:** to try a new library, write an adapter for the port and add
 * one line to `test/adapters/contracts.test.ts` calling the matching
 * `...Contract` function with it. When the contract passes, the rest of the
 * program will work with the new library.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type {
  FileSystem,
  GrayImage,
  ImageDecoder,
  MarkerEncoder,
  PdfFormFieldReader,
  PdfFormRenderer,
  PdfPageRasterizer,
  PdfTextInspector,
  QrCodeReader,
  ReviewWorkbookStore,
  ScanRectifier,
  SignatureInspector,
  SpreadsheetReader,
  TextMetrics,
} from "../../src/kernel/ports";
import type { FontStyle, LayoutDocument } from "../../src/kernel/model/layout";
import { joinPath } from "../../src/kernel/util/path";

export const FIX = join(__dirname, "..", "fixtures");
export const sample = (rel: string) => readFile(join(FIX, "exempel", "HT26", "inkommet", rel)).then((b) => new Uint8Array(b));

// ---------------------------------------------------------------- TextMetrics
export function textMetricsContract(name: string, make: () => TextMetrics, drawnWith: { renderer: PdfFormRenderer; text: PdfTextInspector }) {
  describe(`TextMetrics contract: ${name}`, () => {
    const m = make();
    const samples: [string, FontStyle][] = [
      ["Namn", "regular"],
      ["Åäö Göransson", "bold"],
      ["Hello – world", "italic"],
      ["AVATAR Tower, Wave", "regular"],
    ];
    it("measures text exactly as wide as the renderer draws it, kerning included", async () => {
      const items = samples.map(([text, font], i) => ({
        kind: "text" as const,
        x: 50,
        y: 800 - i * 30,
        text,
        font,
        size: 10,
        color: { r: 0, g: 0, b: 0 },
        align: "left" as const,
        role: { type: "paragraph" as const },
      }));
      const layout = {
        title: "Metrics",
        lang: "en",
        width: 595.28,
        height: 841.89,
        pages: [{ items }],
      };
      const doc = await drawnWith.text.open(await drawnWith.renderer.render(layout));
      const runs = await doc.textRuns(0);
      await doc.close();
      for (const [text, font] of samples) {
        const run = runs.find((r) => r.text === text);
        expect(run, text).toBeDefined();
        expect(m.widthOf(text, font, 10), text).toBeCloseTo(run!.width, 1);
      }
    });
    it("gives a positive width to every letter, and none to an empty text", () => {
      for (const [text, font] of samples) expect(m.widthOf(text, font, 10)).toBeGreaterThan(0);
      expect(m.widthOf("", "regular", 10)).toBe(0);
    });
    it("scales linearly with size", () => {
      expect(m.widthOf("Stipendium", "regular", 18)).toBeCloseTo(2 * m.widthOf("Stipendium", "regular", 9), 6);
    });
  });
}

// ---------------------------------------------------------------- SpreadsheetReader
export function spreadsheetReaderContract(name: string, make: () => SpreadsheetReader) {
  describe(`SpreadsheetReader contract: ${name}`, () => {
    it("reads every sheet, with whole numbers as plain text and positions kept", async () => {
      const sheets = await make().readSheets(new Uint8Array(await readFile(join(FIX, "blankettdefinitioner.xlsx"))));
      expect(sheets.map((s) => s.name)).toContain("Blanketter");
      const blanketter = sheets.find((s) => s.name === "Blanketter")!;
      const head = blanketter.rows[0];
      const ansokan = blanketter.rows.find((r) => r[0] === "ansokan")!;
      expect(ansokan[head.indexOf("etikettbredd")]).toBe("150");
      expect(ansokan[head.indexOf("vittnen")]).toBe("2");
      expect(ansokan[head.indexOf("titel_svenska")]).toBe("Ansökan nationsstipendium");
      // an Excel checkbox (a yes/no cell) reads as text the kernel understands
      const kinds = sheets.find((s) => s.name === "Dokumenttyper")!;
      expect(kinds.rows[1][kinds.rows[0].indexOf("pdf")]).toBe("True");
      for (const s of sheets) for (const r of s.rows) for (const c of r) expect(typeof c).toBe("string");
    });
  });
}

// ---------------------------------------------------------------- PdfFormRenderer (+ readers, round trip)
export const tinyLayout: LayoutDocument = {
  title: "Kontrakt - test",
  lang: "sv",
  width: 595.28,
  height: 841.89,
  pages: [
    {
      items: [
        {
          kind: "text",
          x: 50,
          y: 800,
          text: "Rubrik åäö",
          font: "bold",
          size: 14,
          color: { r: 0, g: 0, b: 0 },
          align: "left",
          role: { type: "heading", level: 1 },
        },
        {
          kind: "text",
          x: 56,
          y: 28,
          text: "GH-blankett test-sv-abcdef",
          font: "regular",
          size: 6.5,
          color: { r: 0, g: 0, b: 0 },
          align: "left",
          role: { type: "decoration" },
        },
        {
          kind: "rect",
          x: 100,
          y: 100,
          width: 50,
          height: 50,
          fill: { r: 0, g: 0, b: 0 },
          lineWidth: 0,
        },
        {
          kind: "textField",
          name: "namn",
          x: 200,
          y: 700,
          width: 200,
          height: 16,
          tooltip: "Namn",
          fontSize: 10,
          comb: false,
          multiline: false,
          style: { border: { r: 0.5, g: 0.5, b: 0.6 }, background: { r: 0.93, g: 0.95, b: 0.98 }, borderWidth: 0.6 },
        },
        {
          kind: "textField",
          name: "pnr",
          x: 200,
          y: 670,
          width: 162,
          height: 16,
          tooltip: "Pnr",
          fontSize: 10,
          maxLength: 12,
          comb: true,
          multiline: false,
          style: { border: { r: 0.5, g: 0.5, b: 0.6 }, background: { r: 0.93, g: 0.95, b: 0.98 }, borderWidth: 0.6 },
        },
        {
          kind: "checkBox",
          name: "ok",
          x: 50,
          y: 640,
          size: 11,
          tooltip: "OK",
          style: { border: { r: 0.5, g: 0.5, b: 0.6 }, background: { r: 0.93, g: 0.95, b: 0.98 }, borderWidth: 0.6 },
        },
        {
          kind: "radio",
          name: "termin",
          value: "ht",
          x: 50,
          y: 610,
          size: 11,
          tooltip: "HT",
          style: { border: { r: 0.5, g: 0.5, b: 0.6 }, background: { r: 0.93, g: 0.95, b: 0.98 }, borderWidth: 0.6 },
        },
        {
          kind: "radio",
          name: "termin",
          value: "vt",
          x: 90,
          y: 610,
          size: 11,
          tooltip: "VT",
          style: { border: { r: 0.5, g: 0.5, b: 0.6 }, background: { r: 0.93, g: 0.95, b: 0.98 }, borderWidth: 0.6 },
        },
      ],
    },
    {
      items: [
        {
          kind: "text",
          x: 50,
          y: 800,
          text: "Sida två",
          font: "regular",
          size: 9,
          color: { r: 0, g: 0, b: 0 },
          align: "left",
          role: { type: "paragraph" },
        },
      ],
    },
  ],
};

export function pdfFormRendererContract(name: string, make: () => PdfFormRenderer, readers: { fields: PdfFormFieldReader; text: PdfTextInspector }) {
  describe(`PdfFormRenderer contract: ${name}`, () => {
    it("creates one AcroForm field per field item, with the given names and kinds", async () => {
      const pdf = await make().render(tinyLayout);
      const fields = await readers.fields.readFields(pdf);
      const byName = Object.fromEntries(fields.map((f) => [f.name, f.type]));
      expect(byName).toEqual({
        namn: "text",
        pnr: "text",
        ok: "button",
        termin: "button",
      });
    });
    it("draws text so that it can be extracted again (footer recognition depends on it)", async () => {
      const doc = await readers.text.open(await make().render(tinyLayout));
      expect(doc.pageCount).toBe(2);
      const runs = await doc.textRuns(0);
      expect(runs.map((r) => r.text).join(" ")).toContain("GH-blankett test-sv-abcdef");
      expect(runs.map((r) => r.text).join(" ")).toContain("Rubrik åäö");
      await doc.close();
    });
  });
}

// ---------------------------------------------------------------- PdfFormFieldReader
export function pdfFormFieldReaderContract(name: string, make: () => PdfFormFieldReader) {
  describe(`PdfFormFieldReader contract: ${name}`, () => {
    it("reads live values of an unsigned, filled form", async () => {
      const fields = await make().readFields(await sample("Ek_Hanna/ansokan-osignerad.pdf"));
      expect(fields.length).toBe(83);
      const filled = fields.filter((f) => f.value && f.value !== "Off");
      expect(filled.length).toBeGreaterThan(0);
      for (const f of fields) expect([
        "text",
        "button",
        "choice",
        "signature",
        "unknown",
      ]).toContain(f.type);
    });
    it("reports signature fields of a signed, flattened form without values", async () => {
      const fields = await make().readFields(await sample("Andersson_Anna/ansokan.pdf"));
      expect(fields.filter((f) => f.type === "signature").map((f) => f.value)).toEqual([null, null, null]);
    });
  });
}

// ---------------------------------------------------------------- PdfTextInspector
export function pdfTextInspectorContract(name: string, make: () => PdfTextInspector) {
  describe(`PdfTextInspector contract: ${name}`, () => {
    it("returns positioned runs in PDF user space, including text inside flattened fields", async () => {
      const doc = await make().open(await sample("Berg_Erik/application.pdf"));
      expect(doc.pageSize(0).width).toBeCloseTo(595.28, 1);
      const runs = await doc.textRuns(0);
      const name = runs.find((r) => r.text.includes("Erik Berg"))!;
      expect(name).toBeDefined();
      expect(name.x).toBeGreaterThan(195);
      expect(name.y).toBeGreaterThan(690);
      await doc.close();
    });
    it("keeps text that overflows past the page edge", async () => {
      const doc = await make().open(await sample("Berg_Erik/application.pdf"));
      const all = (await doc.textRuns(1)).map((r) => r.text).join("");
      expect(all).toContain("before returning to studies");
      await doc.close();
    });
    it("throws on bytes that are not a PDF", async () => {
      await expect(make().open(new TextEncoder().encode("not a pdf"))).rejects.toBeTruthy();
    });
  });
}

// ---------------------------------------------------------------- PdfPageRasterizer
export function pdfPageRasterizerContract(name: string, make: () => PdfPageRasterizer, renderer: PdfFormRenderer) {
  describe(`PdfPageRasterizer contract: ${name}`, () => {
    it("renders on white, black where drawn, at the requested scale", async () => {
      const r = await make().open(await renderer.render(tinyLayout));
      const img = await r.renderPage(0, 2);
      expect(img.width).toBe(Math.floor(595.28 * 2));
      expect(img.pixels.length).toBe(img.width * img.height);
      const at = (x: number, y: number) => img.pixels[Math.round((841.89 - y) * 2) * img.width + Math.round(x * 2)];
      expect(at(125, 125)).toBeLessThan(30); // inside the black rect
      expect(at(300, 300)).toBeGreaterThan(240); // empty paper
      await r.close();
    });
  });
}

// ---------------------------------------------------------------- SignatureInspector
export function signatureInspectorContract(name: string, make: () => SignatureInspector) {
  describe(`SignatureInspector contract: ${name}`, () => {
    it("reports three intact signatures signed one after another", async () => {
      const facts = await make().inspect(await sample("Andersson_Anna/ansokan.pdf"));
      expect(facts.map((f) => f.signerName)).toEqual(["Anna Andersson", "Bertil Bengtsson", "Cecilia Carlsson"]);
      expect(facts.map((f) => f.signerId)).toEqual(["anan1234@user.uu.se", "bebe5678@user.uu.se", "cc@eduid.se"]);
      expect(facts.every((f) => f.intact && f.contentUnchanged && !f.error)).toBe(true);
      expect(facts.map((f) => f.coversWholeFile)).toEqual([false, false, true]);
      expect(facts.map((f) => f.laterRevisionsSigned)).toEqual([true, true, false]);
      expect(facts[0].signingTime).toBeInstanceOf(Date);
    });
    it("detects a change to signed content", async () => {
      const bytes = await sample("Berg_Erik/application.pdf");
      bytes[2000] ^= 0x01; // one bit inside the signed range
      const facts = await make().inspect(bytes);
      expect(facts).toHaveLength(1);
      expect(facts[0].intact).toBe(false);
      expect(facts[0].contentUnchanged).toBe(false);
    });
    it("reports unchanged content when only the signature value is broken (as Web Crypto sees eduSign's, #93)", async () => {
      const bytes = await sample("Berg_Erik/application.pdf");
      const text = new TextDecoder("latin1").decode(bytes);
      const [, start, length] = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)/.exec(text)!.map(Number);
      const hole = start + length; // the "<" that opens the signature package
      const end = text.indexOf(">", hole);
      // the RSA signature value is the last long run of hex before the zero padding
      const hex = text.slice(hole + 1, end).replace(/0+$/, "");
      bytes[hole + hex.length - 4] ^= 0x01; // change one hex digit near the end of the signature value
      const facts = await make().inspect(bytes);
      expect(facts.map((f) => [f.intact, f.contentUnchanged, f.error])).toEqual([[false, true, undefined]]);
    });
    it("returns nothing for an unsigned file", async () => {
      expect(await make().inspect(await sample("Ek_Hanna/ansokan-osignerad.pdf"))).toEqual([]);
    });
  });
}

// ---------------------------------------------------------------- ReviewWorkbookStore
export function reviewWorkbookStoreContract(name: string, make: () => ReviewWorkbookStore) {
  describe(`ReviewWorkbookStore contract: ${name}`, () => {
    it("round-trips sheets, headers and rows", async () => {
      const store = make();
      const wb = store.create();
      const s = wb.addSheet({
        name: "Översikt",
        header: ["mapp", "granskning"],
        freezeAt: { row: 2, column: 3 },
        listValidations: [
          {
            column: 2,
            fromRow: 2,
            toRow: 50,
            values: ["A", "B"],
          },
        ],
      });
      expect(s.appendRow(["Anna", "A"])).toBe(2);
      expect(s.appendRow(["Bo", ""])).toBe(3);
      s.setCell(3, 2, "B", { fill: "warning", wrap: true });
      s.appendHeader("ny");
      const again = await store.load(await wb.toBytes());
      expect(again.sheetNames()).toEqual(["Översikt"]);
      const s2 = again.sheet("Översikt");
      expect(s2.headers()).toEqual(["mapp", "granskning", "ny"]);
      expect(s2.dataRows().map((r) => r.slice(0, 2))).toEqual([["Anna", "A"], ["Bo", "B"]]);
    });
  });
}

// ---------------------------------------------------------------- Scan ports
export function qrContract(name: string, make: () => QrCodeReader, encoder: MarkerEncoder) {
  describe(`QrCodeReader contract: ${name}`, () => {
    it("reads a code produced by the MarkerEncoder at print-like resolution", async () => {
      const modules = encoder.qrCode("GH:848631:1");
      const px = 4;
      const quiet = 4 * px;
      const size = modules.length * px + 2 * quiet;
      const img: GrayImage = { width: size, height: size, pixels: new Uint8Array(size * size).fill(255) };
      modules.forEach((row, r) => row.forEach((dark, c) => {
        if (!dark) return;
        for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) img.pixels[(quiet + r * px + y) * size + quiet + c * px + x] = 0;
      }));
      expect(await make().read(img)).toEqual(["GH:848631:1"]);
    });
  });
}

export function scanRectifierContract(name: string, make: () => ScanRectifier, encoder: MarkerEncoder) {
  describe(`ScanRectifier contract: ${name}`, () => {
    const draw = (img: GrayImage, modules: boolean[][], left: number, top: number, px: number) =>
      modules.forEach((row, r) => row.forEach((dark, c) => {
        if (!dark) return;
        for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) img.pixels[(top + r * px + y) * img.width + left + c * px + x] = 0;
      }));
    const W = 600, H = 800, PX = 12;
    const sheet = () => {
      const img: GrayImage = { width: W, height: H, pixels: new Uint8Array(W * H).fill(255) };
      const at: Record<number, [number, number]> = {
        0: [40, 40],
        1: [W - 40 - 6 * PX, 40],
        2: [W - 40 - 6 * PX, H - 40 - 6 * PX],
        3: [40, H - 40 - 6 * PX],
      };
      for (const id of [
        0,
        1,
        2,
        3,
      ]) draw(img, encoder.alignmentMarker(id), at[id][0], at[id][1], PX);
      return { img, at };
    };

    it("finds the markers with ids and corners in TL, TR, BR, BL order", async () => {
      const { img, at } = sheet();
      const found = (await make().detectMarkers(img, encoder.dictionary)).sort((a, b) => a.id - b.id);
      expect(found.map((m) => m.id)).toEqual([
        0,
        1,
        2,
        3,
      ]);
      for (const m of found) {
        const [x, y] = at[m.id];
        expect(m.corners[0][0]).toBeCloseTo(x, -1);
        expect(m.corners[0][1]).toBeCloseTo(y, -1);
        expect(m.corners[2][0]).toBeCloseTo(x + 6 * PX, -1);
        expect(m.corners[2][1]).toBeCloseTo(y + 6 * PX, -1);
      }
    });

    it("warps points onto their targets and refuses inconsistent pairs", async () => {
      const { img } = sheet();
      // shift everything by (+10, +20): the black marker pixel at (45,45) must land at (55,65)
      const pairs = [
        [0, 0],
        [W, 0],
        [W, H],
        [0, H],
        [W / 2, H / 3],
      ].map(([x, y]) => ({ from: [x, y] as [number, number], to: [x + 10, y + 20] as [number, number] }));
      const out = (await make().warp(img, pairs, W, H))!;
      expect(out.pixels[65 * W + 55]).toBeLessThan(60);
      expect(out.pixels[5 * W + 5]).toBeGreaterThan(200);
      const nonsense = [
        [0, 0],
        [W, 0],
        [W, H],
        [0, H],
      ].map(([x, y], i) => ({ from: [x, y] as [number, number], to: [(i * 977) % W, (i * 331) % 17] as [number, number] }));
      expect(await make().warp(img, [...nonsense, ...nonsense.map((p) => ({ from: [p.from[0] / 2, p.from[1] / 3] as [number, number], to: [p.to[1], p.to[0]] as [number, number] }))], W, H)).toBeNull();
    });
  });
}

export function imageDecoderContract(name: string, make: () => ImageDecoder, encodePng: (img: GrayImage) => Promise<Uint8Array>) {
  describe(`ImageDecoder contract: ${name}`, () => {
    it("decodes a PNG to grayscale and declines unknown formats", async () => {
      const img: GrayImage = {
        width: 4,
        height: 2,
        pixels: new Uint8Array([
          0,
          255,
          0,
          255,
          128,
          128,
          128,
          128,
        ]),
      };
      const out = (await make().decode(await encodePng(img), ".png"))!;
      expect([out.width, out.height]).toEqual([4, 2]);
      expect(out.pixels[0]).toBeLessThan(5);
      expect(out.pixels[1]).toBeGreaterThan(250);
      expect(Math.abs(out.pixels[4] - 128)).toBeLessThan(3);
      expect(await make().decode(new Uint8Array([1, 2, 3]), ".heic")).toBeNull();
    });
  });
}

// ---------------------------------------------------------------- FileSystem (reading)
/**
 * Files to give a file system before the reading checks: path below the root
 * (always written with `/`) to bytes.
 */
export type FileSeed = Record<string, Uint8Array>;

export function fileSystemReadContract(name: string, make: (files: FileSeed) => Promise<{ fs: FileSystem; root: string }>) {
  describe(`FileSystem contract (reading): ${name}`, () => {
    const pdf = new Uint8Array([
      0x25,
      0x50,
      0x44,
      0x46,
    ]);
    const seed: FileSeed = {
      "ansokan.pdf": pdf,
      "notes.txt": new TextEncoder().encode("Ansökan, Gästrike-Hälsinge"),
      "bilagor/intyg.pdf": pdf,
    };

    it("reads files and UTF-8 text", async () => {
      const { fs, root } = await make(seed);
      expect(await fs.readFile(joinPath(root, "ansokan.pdf"))).toEqual(pdf);
      expect(await fs.readTextFile(joinPath(root, "notes.txt"))).toBe("Ansökan, Gästrike-Hälsinge");
      expect(await fs.readFile(joinPath(root, "bilagor", "intyg.pdf"))).toEqual(pdf);
    });

    it("lists a folder's files and sub-folders, but not what is inside the sub-folders", async () => {
      const { fs, root } = await make(seed);
      const entries = (await fs.readDir(root)).sort((a, b) => a.name.localeCompare(b.name));
      expect(entries).toEqual([
        { name: "ansokan.pdf", isDirectory: false, isFile: true },
        { name: "bilagor", isDirectory: true, isFile: false },
        { name: "notes.txt", isDirectory: false, isFile: true },
      ]);
      expect((await fs.readDir(joinPath(root, "bilagor"))).map((e) => e.name)).toEqual(["intyg.pdf"]);
    });

    it("knows what exists, and fails to read a missing file", async () => {
      const { fs, root } = await make(seed);
      expect(await fs.exists(joinPath(root, "ansokan.pdf"))).toBe(true);
      expect(await fs.exists(joinPath(root, "bilagor"))).toBe(true);
      expect(await fs.exists(joinPath(root, "missing.pdf"))).toBe(false);
      await expect(fs.readFile(joinPath(root, "missing.pdf"))).rejects.toThrow();
    });
  });
}
