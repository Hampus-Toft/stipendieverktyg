/**
 * # Kernel unit tests - Test
 *
 * **What it checks:** the kernel's rules one by one: personal numbers, name
 * matching, signature verdicts, file classification, answer reading, the
 * version-code helpers, word wrap, placeholders, paths, definitions validation,
 * and a whole build run.
 *
 * **Why no libraries:** ports are replaced by the in-memory fakes in `fakes.ts`,
 * which proves the kernel works without any PDF, Excel or image library.
 */
import { describe, expect, it } from "vitest";
import { checkRoles, personnummerProblem, samePerson } from "../../src/kernel/import/checks";
import { signatureStatus } from "../../src/kernel/import/signatures";
import { msg, translator } from "../../src/kernel/i18n/messages";
import { CATALOGS } from "../../src/locales/catalogs";
import {
  attachmentKeywords,
  classifyPdfText,
  DOC_TYPES,
  KIND_OTHER,
  KIND_SCANNED,
} from "../../src/kernel/import/classify";
import { inkRatio, readLiveValues, textInRect } from "../../src/kernel/import/readFields";
import { requirementWarnings } from "../../src/kernel/import/applicant";
import { tickWarnings } from "../../src/kernel/import/inspectFile";
import { geometryHash, roundCoordinate } from "../../src/kernel/build/versionHash";
import { wrapText } from "../../src/kernel/build/wrap";
import {
  fillText,
  findLinks,
  safeFileName,
  split,
} from "../../src/kernel/build/texts";
import { parseDefinitions, parseDocumentKinds } from "../../src/kernel/build/definitions";
import { convertWorkbook } from "../../src/kernel/build/convertWorkbook";
import { DefinitionError } from "../../src/kernel/model/errors";
import { FormLayout } from "../../src/kernel/build/layoutEngine";
import type { LayoutText } from "../../src/kernel/model/layout";
import { validateForm, validateRequirements } from "../../src/kernel/build/validate";
import { buildForms, scholarshipRules } from "../../src/kernel/build/buildForms";
import { joinPath, parentPath, baseName } from "../../src/kernel/util/path";
import { parseQrPayload, qrPayload } from "../../src/kernel/model/scanMarks";
import type { DocumentKind, TemplateEntry } from "../../src/kernel/model/template";
import { FixedClock } from "../../src/adapters/system/SystemClock";
import { WebCryptoHasher } from "../../src/adapters/webcrypto/WebCryptoHasher";
import { ArucoQrMarkerEncoder } from "../../src/adapters/aruco-qrcode/ArucoQrMarkerEncoder";
import { MemoryFileSystem, RecordingRenderer, fixedWidthMetrics } from "./fakes";

const entry = (over: Partial<TemplateEntry> = {}): TemplateEntry => ({
  id: "ansokan",
  lang: "sv",
  hash: "abcdef",
  titel: "",
  vittnen: 0,
  intygare: 0,
  kraver: [],
  byggd: "",
  fields: [],
  radio_labels: {},
  ...over,
});

describe("personnummer", () => {
  it("accepts a valid number, and coordination numbers (day + 60)", () => {
    expect(personnummerProblem("198112189876")).toBeNull();
    expect(personnummerProblem("198112789876")?.key).not.toBe("import-log-warning-personalNumberDate");
  });
  it("explains what is wrong", () => {
    expect(personnummerProblem("12345")?.key).toBe("import-log-warning-personalNumberLength");
    expect(personnummerProblem("200102301234")?.key).toBe("import-log-warning-personalNumberDate");
    expect(personnummerProblem("198112189875")?.key).toBe("import-log-warning-invalidCheckDigit");
  });
});

describe("names and signatures", () => {
  it("matches names loosely but safely", () => {
    expect(samePerson("Anna Andersson", "anna  andersson")).toBe(true);
    expect(samePerson("Anna Maria Andersson", "Anna Andersson")).toBe(true);
    expect(samePerson("Anna", "Anna Andersson")).toBe(false);
    expect(samePerson("Cecilia Karlsson", "Cecilia Carlsson")).toBe(false);
  });
  it("finds who has not signed", () => {
    const sigs = [
      {
        status: "ok" as const,
        error: "",
        name: "Anna Andersson",
        id: "anan1234@user.uu.se",
        time: "",
      },
    ];
    const w = checkRoles({ namn: "Anna Andersson", vittne1_namn: "Bo Ek" }, sigs, 1, 0);
    expect(w).toEqual([
      msg("import-log-warning-tooFewSignatures", { count: 1, expected: 2 }),
      msg("import-log-warning-witnessNotSigned", { n: 1, name: "Bo Ek" }),
    ]);
    expect(w.map(translator(CATALOGS.sv))).toEqual(["1 av 2 signaturer", "vittne 1 (Bo Ek) har inte signerat"]);
  });
  it("turns signature facts into a status", () => {
    const base = {
      signerName: "",
      signerId: "",
      signingTime: null,
      intact: true,
      contentUnchanged: true,
      coversWholeFile: false,
      laterRevisionsSigned: false,
    };
    expect(signatureStatus({ ...base, coversWholeFile: true })).toBe("ok");
    expect(signatureStatus({ ...base, laterRevisionsSigned: true })).toBe("ok");
    expect(signatureStatus(base)).toBe("changedAfterSigning");
    expect(signatureStatus({ ...base, intact: false, contentUnchanged: false })).toBe("invalid");
    // eduSign (#93): content unchanged, signature not verifiable by Web Crypto
    expect(signatureStatus({ ...base, intact: false, coversWholeFile: true })).toBe("unverified");
    expect(signatureStatus({ ...base, intact: false })).toBe("changedAfterSigning");
    expect(signatureStatus({ ...base, error: "ASN1Error" })).toBe("error");
  });
});

describe("reading values", () => {
  it("recognises our forms by the footer and other files by keywords", () => {
    const index = { "ansokan-sv-abcdef": entry() };
    expect(classifyPdfText("... GH-blankett ansokan-sv-abcdef ...", "", index).entry).toBe(index["ansokan-sv-abcdef"]);
    expect(classifyPdfText("GH-blankett ansokan-sv-123456", "", index).note?.key).toBe("import-log-warning-unknownFormVersion");
    expect(classifyPdfText("", "Utdrag ur Ladok Resultatintyg", index).kind).toBe("ladok_intyg");
    expect(classifyPdfText("", "   ", index).kind).toBe(KIND_SCANNED);
  });
  it("recognises attachments by the document kinds of the newest form version (ADR 0012)", () => {
    const kind = (key: string, keywords: string[], pdf = true): DocumentKind => ({
      key,
      sv: key,
      en: key,
      keywords,
      pdf,
    });
    const old = entry({ byggd: "2026-01-01 10:00" });
    const before = entry({ hash: "111111", byggd: "2026-02-01 10:00", documentKinds: [kind("ladok_intyg", ["Ladok"])] });
    const newest = entry({
      hash: "222222",
      byggd: "2026-03-01 10:00",
      documentKinds: [
        kind("ladok_intyg", ["Ladok"]),
        kind("medlemsintyg", ["Medlemsbevis"]),
        kind("app_screenshot", ["Medlem"], false),
      ],
    });
    const index = { "ansokan-sv-111111": before, "ansokan-sv-222222": newest, "ansokan-sv-abcdef": old };
    expect(attachmentKeywords(index)).toEqual([["ladok_intyg", ["Ladok"]], ["medlemsintyg", ["Medlemsbevis"]]]);
    expect(classifyPdfText("", "Medlemsbevis Gästrike-Hälsinge nation", index).kind).toBe("medlemsintyg");
    // a kind that need not be a PDF is never recognised by keywords
    expect(classifyPdfText("", "Medlem sedan 2024", index).kind).toBe(KIND_OTHER);
    // kinds no longer on the sheet are not recognised
    expect(classifyPdfText("", "Skatteverket Personbevis", index).kind).toBe(KIND_OTHER);
    // old paper versions of our forms stay in code
    expect(classifyPdfText("", "BEVAKNINGSBLANKETT", index).note?.key).toBe("import-log-warning-oldForm");
  });
  it("falls back to the list in code when no form version lists document kinds", () => {
    const index = { "ansokan-sv-abcdef": entry() };
    expect(attachmentKeywords(index)).toBe(DOC_TYPES);
    expect(classifyPdfText("", "Skatteverket Personbevis", index).kind).toBe("personbevis");
  });
  it("maps live button states to labels", () => {
    const e = entry({ radio_labels: { termin: { ht: "HT", vt: "VT" } } });
    expect(readLiveValues([
      { name: "termin", type: "button", value: "vt" },
      { name: "ok", type: "button", value: "Yes" },
      { name: "nej", type: "button", value: "Off" },
      { name: "namn", type: "text", value: "Anna" },
      { name: "Signatur1", type: "signature", value: null },
    ], e)).toEqual({
      termin: "VT",
      ok: "X",
      nej: "",
      namn: "Anna",
    });
  });
  it("collects text inside a field box and flags overflow", () => {
    const f = {
      name: "x",
      kind: "text" as const,
      page: 0,
      rect: [
        100,
        100,
        200,
        116,
      ] as [number, number, number, number],
    };
    const run = (text: string, x: number, width: number) => ({
      text,
      x,
      y: 104,
      width,
      height: 10,
      endOfLine: false,
    });
    expect(textInRect([run("Hej", 102, 20)], f)).toEqual({ text: "Hej", overflow: false });
    expect(textInRect([run("Mycket lång text", 102, 150)], f).overflow).toBe(true);
    expect(textInRect([run("Utanför", 300, 20)], f).text).toBe("");
  });
  it("measures ink in the middle of a box", () => {
    const img = { width: 30, height: 30, pixels: new Uint8Array(900).fill(255) };
    for (let y = 10; y < 20; y++) for (let x = 10; x < 20; x++) img.pixels[y * 30 + x] = 0;
    expect(inkRatio(img, [
      3,
      3,
      7,
      7,
    ], 10, 3)).toBeGreaterThan(0.5);
    expect(inkRatio(img, [
      0,
      7,
      3,
      10,
    ], 10, 3)).toBe(0);
  });
});

describe("required documents", () => {
  const kind = (key: string, pdf: boolean): DocumentKind => ({
    key,
    sv: key,
    en: key,
    keywords: [key],
    pdf,
  });
  const form = entry({
    kraver: ["ladok_intyg"],
    documentKinds: [
      kind("ladok_intyg", true),
      kind("personbevis", true),
      kind("medlemskap", false),
    ],
    scholarshipRules: [
      {
        key: "resa",
        requires: ["personbevis", "medlemskap"],
        reminderSv: "Bifoga personbevis.",
        reminderEn: "Attach a personal certificate.",
      },
      {
        key: "flit",
        requires: ["ladok_intyg"],
        reminderSv: "",
        reminderEn: "",
      },
    ],
  });
  const keys = (w: ReturnType<typeof requirementWarnings>) => w.map((m) => [
    m.key,
    m.params?.kind ?? m.params?.reminder,
    m.params?.scholarship ?? "",
  ]);

  it("adds the requirements and reminders of each ticked scholarship to the form's", () => {
    const warnings = requirementWarnings([{ entry: form, values: { stip_resa: "X", stip_flit: "X" } }], new Set(["ansokan"]));
    expect(keys(warnings)).toEqual([
      [
        "import-log-warning-missingAttachment",
        "ladok_intyg",
        "",
      ],
      [
        "import-log-warning-scholarshipAttachmentNotChecked",
        "medlemskap",
        "resa",
      ],
      [
        "import-log-warning-missingScholarshipAttachment",
        "personbevis",
        "resa",
      ],
      [
        "import-log-warning-scholarshipReminder",
        "Bifoga personbevis.",
        "resa",
      ],
    ]);
    expect(translator(CATALOGS.en)(warnings[2])).toBe("missing personbevis, required for the scholarship resa");
  });
  it("is quiet about unticked scholarships and documents that were found", () => {
    expect(requirementWarnings([{ entry: form, values: { stip_resa: "" } }], new Set(["ladok_intyg"]))).toEqual([]);
    const enForm = { ...form, lang: "en" as const };
    const found = requirementWarnings([{ entry: enForm, values: { stip_resa: "X" } }], new Set(["ladok_intyg", "personbevis"]));
    expect(keys(found).map(([k, v]) => [k, v])).toEqual([
      ["import-log-warning-scholarshipAttachmentNotChecked", "medlemskap"],
      ["import-log-warning-scholarshipReminder", "Attach a personal certificate."],
    ]);
  });
  it("has no scholarship rules written in code any more: they are reminders in the definitions", () => {
    expect(tickWarnings({ stip_goransson_sandviken_stud: "X" })).toEqual([]);
  });
  it("keeps today's warnings for a version built before scholarship rules existed", () => {
    const old = requirementWarnings([{ entry: entry({ kraver: ["ladok_intyg"] }), values: { stip_resa: "X" } }], new Set());
    expect(keys(old)).toEqual([["import-log-warning-missingAttachment", "ladok_intyg", ""]]);
  });
});

describe("build helpers", () => {
  it("rounds coordinates to 2 decimals", () => {
    expect(roundCoordinate(696.8897637795277)).toBe(696.89);
    expect(roundCoordinate(50)).toBe(50);
  });
  it("fingerprints the field list as plain JSON", async () => {
    const seen: string[] = [];
    const hasher = { sha1Hex: async (data: string) => (seen.push(data), "abcdef0123") };
    const field = {
      name: "namn",
      page: 0,
      rect: [
        50,
        700,
        200.5,
        716,
      ],
    };
    const code = await geometryHash(hasher, "ansokan", "sv", [field]);
    expect(code).toBe("abcdef");
    expect(seen).toEqual(['["ansokan","sv",[["namn",0,[50,700,200.5,716],null]]]']);
  });
  it("wraps greedily: words on a line until the next one does not fit", () => {
    expect(wrapText(fixedWidthMetrics, "aa bb cc", 6, 2, "regular")).toEqual(["aa bb", "cc"]);
    expect(wrapText(fixedWidthMetrics, "", 10, 2, "regular")).toEqual([""]);
    expect(wrapText(fixedWidthMetrics, "ett\ntvå", 100, 2, "regular")).toEqual(["ett", "två"]);
  });
  it("fills placeholders and rejects unknown ones", () => {
    expect(fillText("{a} och {b}", { a: "{b}!", b: "B" })).toBe("B! och B");
    expect(() => fillText("{unknown}", {}, {}, "row 3")).toThrow(/build-dialog-error-unknownPlaceholder/);
    expect(split(" a; b ;c ")).toEqual(["a", "b", "c"]);
    expect(safeFileName("Ansökan Göransson/2026?")).toBe("Ansokan Goransson2026");
  });
  it("finds e-mail and web addresses, without the full stop after them", () => {
    expect(findLinks("Frågor? Mejla stipendier@ghnation.se.")).toEqual([
      {
        start: 14,
        end: 36,
        target: "mailto:stipendier@ghnation.se",
      },
    ]);
    expect(findLinks("Se www.ghnation.se eller https://ghnation.se/stipendier, tack").map((l) => l.target)).toEqual([
      "https://www.ghnation.se",
      "https://ghnation.se/stipendier",
    ]);
    expect(findLinks("Inga länkar här, bara 2 @ 3")).toEqual([]);
  });
  it("round-trips the QR payload", () => {
    expect(parseQrPayload(qrPayload("a1b2c3", 1))).toEqual({ hash: "a1b2c3", page: 1 });
    expect(parseQrPayload("https://example.com")).toBeNull();
  });
  it("joins paths in the host's style", () => {
    expect(joinPath("C:\\Users\\x", "inkommet", "a.pdf")).toBe("C:\\Users\\x\\inkommet\\a.pdf");
    expect(joinPath("/home/x/", "y")).toBe("/home/x/y");
    expect(parentPath("/a/b/c")).toBe("/a/b");
    expect(baseName("C:\\a\\b\\")).toBe("b");
  });
});

describe("definitions", () => {
  const sheets = (formRows: string[][]) => [
    {
      name: "Blanketter",
      rows: [
        [
          "id",
          "med",
          "titel_svenska",
          "vittnen",
        ],
        [
          "test",
          "ja",
          "Test",
          "0",
        ],
      ],
    },
    { name: "Gemensamt", rows: [["nyckel", "svenska", "english"], ["sidfot", "Fot", ""]] },
    { name: "Stipendier", rows: [["nyckel", "svenska", "english"]] },
    {
      name: "test",
      rows: [
        [
          "typ",
          "nyckel",
          "svenska",
          "english",
          "val_svenska",
          "delnycklar",
        ],
        ...formRows,
      ],
    },
  ];
  it("reads document kinds from the Dokumenttyper sheet", () => {
    const kinds = parseDocumentKinds({
      name: "Dokumenttyper",
      rows: [
        [
          "nyckel",
          "svenska",
          "english",
          "nyckelord",
          "pdf",
        ],
        [
          "personbevis",
          "Personbevis",
          "Personal certificate",
          "Personbevis; Skatteverket;",
          "True",
        ],
        [
          "medlemskap",
          "Medlemskap",
          "",
          "",
          "False",
        ],
        [
          "betyg",
          "",
          "",
          "Slutbetyg",
          "",
        ],
      ],
    });
    expect(kinds).toEqual([
      {
        key: "personbevis",
        sv: "Personbevis",
        en: "Personal certificate",
        keywords: ["Personbevis", "Skatteverket"],
        pdf: true,
      },
      {
        key: "medlemskap",
        sv: "Medlemskap",
        en: "Medlemskap",
        keywords: [],
        pdf: false,
      },
      {
        key: "betyg",
        sv: "betyg",
        en: "betyg",
        keywords: ["Slutbetyg"],
        pdf: true,
      },
    ]);
    expect(parseDefinitions(sheets([])).kinds).toBeUndefined();
  });
  it("reports every problem with sheet and row", () => {
    const rows = [
      [
        "fält",
        "Namn",
        "Namn",
        "",
      ],
      [
        "val",
        "v",
        "Val",
        "",
        "A;B",
        "a",
      ],
      [
        "unknown",
        "",
        "",
        "",
      ],
    ];
    // rows that cannot be converted are all reported together
    let error: unknown;
    try {
      convertWorkbook(sheets(rows));
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(DefinitionError);
    expect((error as DefinitionError).details.map(translator(CATALOGS.en))).toEqual([
      "test row 3: 2 choices in val_svenska but 1 sub-keys (delnycklar)",
      "test row 4: unknown type 'unknown'",
    ]);
    // the rest is checked once the workbook converts
    const defs = convertWorkbook(sheets(rows.slice(0, 1)));
    expect(validateForm(defs.forms[0], defs.scholarships).map((p) => translator(CATALOGS.en)(p.message))).toEqual([
      "test row 2: the key 'Namn' may only contain a–z, 0–9 and _",
    ]);
  });
  it("stops on a kräver column that names an unknown kind of document", () => {
    const withRequirement = (kraver: string) => {
      const sh = sheets([]);
      sh[0].rows[0].push("kräver");
      sh[0].rows[1].push(kraver);
      return sh;
    };
    // without a Dokumenttyper sheet, the kinds in code are known
    expect(validateRequirements(convertWorkbook(withRequirement("test; ladok_intyg")))).toEqual([]);
    const typo = withRequirement("ladok_intg");
    expect(validateRequirements(convertWorkbook(typo)).map((p) => translator(CATALOGS.en)(p.message))).toEqual([
      "Blanketter row 2: kräver names 'ladok_intg', which is neither on the sheet Dokumenttyper nor a form. Check the spelling, or add the kind to Dokumenttyper.",
    ]);
    // with the sheet, only its kinds are known
    const withSheet = withRequirement("medlemskap; ladok_intyg");
    withSheet.push({ name: "Dokumenttyper", rows: [["nyckel", "pdf"], ["medlemskap", "False"]] });
    expect(validateRequirements(convertWorkbook(withSheet)).map((p) => p.message.params?.kind)).toEqual(["ladok_intyg"]);
    // the Stipendier sheet's kräver is checked too
    const onStip = withRequirement("");
    onStip[2].rows = [["nyckel", "kräver"], ["resa", "personbevis; personbvis"]];
    expect(validateRequirements(convertWorkbook(onStip)).map((p) => translator(CATALOGS.en)(p.message))).toEqual([
      "Stipendier row 2: kräver names 'personbvis', which is neither on the sheet Dokumenttyper nor a form. Check the spelling, or add the kind to Dokumenttyper.",
    ]);
  });
  it("stores the requirements and reminders of the scholarships on a form", () => {
    const scholarship = (key: string, requires: string[], reminder = "") => ({
      key,
      sv: key,
      en: key,
      requires,
      reminder: { sv: reminder, en: "" },
    });
    const stip = [
      scholarship("resa", ["personbevis"], "Bifoga personbevis."),
      scholarship("flit", []),
      scholarship("annan", ["ladok_intyg"]),
    ];
    const field = (name: string) => ({
      name,
      kind: "check" as const,
      page: 0,
      rect: [
        0,
        0,
        1,
        1,
      ] as [number, number, number, number],
    });
    // "flit" has no rule, and "annan" is not on this form
    const fields = [
      field("namn"),
      field("stip_resa"),
      field("stip_flit"),
      field("stip_okand"),
    ];
    expect(scholarshipRules(stip, fields)).toEqual([
      {
        key: "resa",
        requires: ["personbevis"],
        reminderSv: "Bifoga personbevis.",
        reminderEn: "Bifoga personbevis.",
      },
    ]);
    expect(scholarshipRules(stip, [field("namn")])).toEqual([]);
  });
  it("builds forms with fake ports (no PDF library involved)", async () => {
    const fs = new MemoryFileSystem();
    fs.files.set("/p/blankettdefinitioner.xlsx", new Uint8Array([1]));
    const renderer = new RecordingRenderer();
    const ports = {
      fs,
      spreadsheet: {
        readSheets: async () => sheets([
          [
            "fält",
            "namn",
            "Namn",
            "Name",
          ],
          [
            "kryss",
            "ok",
            "OK",
            "",
          ],
        ]),
      },
      metrics: fixedWidthMetrics,
      renderer,
      hasher: new WebCryptoHasher(),
      clock: new FixedClock(new Date(2026, 0, 1)),
      markers: new ArucoQrMarkerEncoder(),
    };
    const report = await buildForms(ports, "/p");
    expect(report.built.map((b) => [b.formId, b.lang, b.pages])).toEqual([["test", "sv", 1], ["test", "en", 1]]);
    expect(report.warnings).toEqual([msg("build-log-warning-englishTextMissing", { where: msg("build-dialog-text-sheetRow", { sheet: "test", row: "3" }) })]);
    expect(renderer.docs).toHaveLength(2);
    const index = JSON.parse(await fs.readTextFile("/p/mallar/index.json"));
    expect(Object.keys(index)).toHaveLength(2);
    expect(index[`test-sv-${report.built[0].hash}`].fields.map((f: { name: string }) => f.name)).toEqual(["namn", "ok"]);
    expect(fs.files.has(`/p/blanketter/test_sv.pdf`)).toBe(true);
    expect(index[`test-sv-${report.built[0].hash}`].documentKinds).toBeUndefined();

    // building again without changes keeps the version codes
    const again = await buildForms(ports, "/p");
    expect(again.built.map((b) => b.hash)).toEqual(report.built.map((b) => b.hash));

    // with a Dokumenttyper sheet, each version records the kinds; the version code stays the same
    const withKinds = sheets([
      [
        "fält",
        "namn",
        "Namn",
        "Name",
      ],
      [
        "kryss",
        "ok",
        "OK",
        "",
      ],
    ]);
    withKinds.push({ name: "Dokumenttyper", rows: [["nyckel", "nyckelord"], ["personbevis", "Skatteverket"]] });
    const third = await buildForms({ ...ports, spreadsheet: { readSheets: async () => withKinds } }, "/p");
    expect(third.built.map((b) => b.hash)).toEqual(report.built.map((b) => b.hash));
    const updated = JSON.parse(await fs.readTextFile("/p/mallar/index.json"));
    expect(updated[`test-en-${report.built[1].hash}`].documentKinds).toEqual([
      {
        key: "personbevis",
        sv: "personbevis",
        en: "personbevis",
        keywords: ["Skatteverket"],
        pdf: true,
      },
    ]);
  });
  it("says what each text is: title, headings, labels, help texts, footer", () => {
    const defs = convertWorkbook([
      {
        name: "Blanketter",
        rows: [
          [
            "id",
            "med",
            "titel_svenska",
            "vittnen",
          ],
          [
            "test",
            "ja",
            "Testblankett",
            "0",
          ],
        ],
      },
      {
        name: "Gemensamt",
        rows: [
          ["nyckel", "svenska", "english"],
          ["sidfot", "Frågor? stipendier@ghnation.se", ""],
          ["sida", "Sida {n} av {total}", ""],
        ],
      },
      { name: "Stipendier", rows: [["nyckel", "svenska", "english"]] },
      {
        name: "test",
        rows: [
          [
            "typ",
            "nyckel",
            "svenska",
            "hjälp_svenska",
          ],
          [
            "rubrik",
            "",
            "Personuppgifter",
            "",
          ],
          [
            "fält",
            "namn",
            "Namn",
            "Som i passet",
          ],
          [
            "text",
            "",
            "ord ".repeat(60).trim(),
            "",
          ],
        ],
      },
    ]);
    const { document } = new FormLayout(defs, defs.forms[0], "sv", fixedWidthMetrics, null, { totalPages: 1 }).build();
    expect(document.lang).toBe("sv");
    const texts = document.pages[0].items.filter((item): item is LayoutText => item.kind === "text");
    const roleOf = (text: string) => texts.find((t) => t.text === text)?.role;
    expect(roleOf("Testblankett")).toEqual({ type: "heading", level: 1 });
    expect(roleOf("Personuppgifter")).toEqual({ type: "heading", level: 2 });
    expect(roleOf("Namn")).toEqual({ type: "label" });
    expect(roleOf("Som i passet")).toEqual({ type: "help" });
    expect(roleOf("Sida 1 av 1")).toEqual({ type: "decoration" });
    expect(texts.find((t) => t.text.startsWith("GH-blankett test-sv-"))?.role).toEqual({ type: "decoration" });

    // the footer's contact line is content, with the e-mail address as a link
    const footer = texts.find((t) => t.text.startsWith("Frågor?"))!;
    expect(footer.role).toEqual({ type: "paragraph" });
    expect(footer.links).toEqual([
      {
        start: 8,
        end: 30,
        target: "mailto:stipendier@ghnation.se",
      },
    ]);

    // a wrapped paragraph: the first line starts the text, the next lines go on with it
    const paragraph = texts.filter((t) => t.role.type === "paragraph" && t !== footer && t.size === 9);
    expect(paragraph.length).toBeGreaterThan(1);
    expect(paragraph.map((t) => !!t.continues)).toEqual(paragraph.map((_, i) => i > 0));
  });
});
