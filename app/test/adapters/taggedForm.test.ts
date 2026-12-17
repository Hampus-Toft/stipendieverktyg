/**
 * # Tagged forms (PDF/UA essentials) - Test
 *
 * **What it checks:** a real form, built with the app's own adapters, has what a
 * screen reader and the PDF/UA-1 standard need (ADR 0013): the document language,
 * a title shown in the window, tab order by structure on every page, every field
 * widget inside its own `Form` structure element, a tooltip (`/TU`) on every
 * field, and the footer's e-mail address as a tagged link. veraPDF checks the
 * whole standard in CI; this test catches the common mistakes quickly.
 *
 * **How:** the PDF is opened with pdf-lib's low-level objects, so the test reads
 * the file itself rather than trusting the renderer.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFString,
  PDFHexString,
  type PDFObject,
} from "pdf-lib";
import {
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";
import { createNodeBuildPorts } from "../../src/composition/node";
import { convertWorkbook } from "../../src/kernel/build/convertWorkbook";
import { FormLayout } from "../../src/kernel/build/layoutEngine";

const FIX = join(__dirname, "..", "fixtures");

let pdf: PDFDocument;

/** Follows a reference to its object. */
const resolve = (o: PDFObject | undefined) => (o instanceof PDFRef ? pdf.context.lookup(o) : o);
/** A dictionary entry, with references followed. */
const get = (dict: PDFDict, key: string) => resolve(dict.get(PDFName.of(key)));
/** A text string's value. */
const text = (o: PDFObject | undefined) => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : undefined);

/** Every structure element's type, found under the element that `/StructParent` key `key` points to. */
function parentTreeEntry(key: number): PDFDict | undefined {
  const root = get(pdf.catalog, "StructTreeRoot") as PDFDict;
  const tree = get(root, "ParentTree") as PDFDict;
  // PDFKit writes a flat number tree: /Nums [key value key value ...]
  const nums = get(tree, "Nums") as PDFArray;
  for (let i = 0; i < nums.size(); i += 2) {
    if ((nums.get(i) as PDFNumber).asNumber() === key) return resolve(nums.get(i + 1)) as PDFDict;
  }
  return undefined;
}

/** Every annotation on every page. */
function annotations(): PDFDict[] {
  return pdf.getPages().flatMap((page) => {
    const annots = page.node.Annots();
    return annots ? annots.asArray().map((a) => resolve(a) as PDFDict) : [];
  });
}

describe("tagged form (PDF/UA essentials)", () => {
  beforeAll(async () => {
    const ports = await createNodeBuildPorts();
    const defs = convertWorkbook(await ports.spreadsheet.readSheets(new Uint8Array(await readFile(join(FIX, "blankettdefinitioner.xlsx")))));
    const form = defs.forms.find((f) => f.id === "ansokan")!;
    const { document } = new FormLayout(defs, form, "sv", ports.metrics, ports.markers, { totalPages: 3, formHash: "abcdef" }).build();
    pdf = await PDFDocument.load(await ports.renderer.render(document), { updateMetadata: false });
  });

  it("states the language, shows the title and is marked as tagged PDF/UA", () => {
    expect(text(get(pdf.catalog, "Lang"))).toBe("sv");
    const viewer = get(pdf.catalog, "ViewerPreferences") as PDFDict;
    expect(get(viewer, "DisplayDocTitle")).toBe(PDFBool.True);
    expect(get(get(pdf.catalog, "MarkInfo") as PDFDict, "Marked")).toBe(PDFBool.True);
    expect(get(pdf.catalog, "StructTreeRoot")).toBeInstanceOf(PDFDict);
    expect(pdf.getTitle()).toBe("Ansökan nationsstipendium");
  });

  it("tabs through every page in structure order", () => {
    for (const page of pdf.getPages()) expect(get(page.node, "Tabs")).toBe(PDFName.of("S"));
  });

  it("puts every field widget in its own Form element", () => {
    const widgets = annotations().filter((a) => get(a, "Subtype") === PDFName.of("Widget"));
    expect(widgets.length).toBeGreaterThan(40);
    const elements = new Set<PDFDict>();
    for (const widget of widgets) {
      const key = (get(widget, "StructParent") as PDFNumber).asNumber();
      const element = parentTreeEntry(key)!;
      expect(get(element, "S")).toBe(PDFName.of("Form"));
      elements.add(element);
    }
    expect(elements.size).toBe(widgets.length);
  });

  it("gives every field a tooltip", () => {
    const fields = pdf.getForm().getFields();
    expect(fields.length).toBeGreaterThan(40);
    for (const field of fields) expect(text(field.acroField.dict.get(PDFName.of("TU"))), field.getName()).toBeTruthy();
  });

  it("makes the footer's e-mail address a tagged link", () => {
    const links = annotations().filter((a) => get(a, "Subtype") === PDFName.of("Link"));
    expect(links.length).toBe(pdf.getPageCount());
    for (const link of links) {
      expect(text(get(get(link, "A") as PDFDict, "URI"))).toBe("mailto:stipendier@ghnation.se");
      expect(text(get(link, "Contents"))).toBe("stipendier@ghnation.se");
      const element = parentTreeEntry((get(link, "StructParent") as PDFNumber).asNumber())!;
      expect(get(element, "S")).toBe(PDFName.of("Link"));
    }
  });
});
