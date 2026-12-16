/**
 * # Inspect one file - Kernel logic (importing)
 *
 * **What it does:** everything the importer learns about one submitted file: what
 * kind of file it is, its signatures, and, for our own forms, the answers and
 * any warnings. Paper forms (photos, scans) are read too.
 *
 * **Why it exists:** it is step 1 of the import (see `importTerm.ts`): look at
 * each file on its own. Combining files per applicant is step 2 (`applicant.ts`);
 * writing to Excel is step 3 (`reviewBook.ts`).
 *
 * **What you will find here:** {@link inspectFile}, its result {@link FileReport},
 * and the value checks {@link typedValueWarnings} and {@link tickWarnings}.
 *
 * @packageDocumentation
 */
import type { GrayImage, InspectPorts, PdfTextDocument } from "../ports";
import type { TemplateEntry, TemplateIndex } from "../model/template";
import { msg, type Message } from "../i18n/messages";
import { extension } from "../util/path";
import { checkRoles, personnummerProblem, type SignatureSummary } from "./checks";
import {
  classifyPdfText,
  IMAGE_EXTENSIONS,
  KIND_IMAGE,
  KIND_OTHER_FILE,
  KIND_SCANNED,
  KIND_UNREADABLE,
  runsToText,
  type Classification,
} from "./classify";
import {
  hasLiveValues,
  readFlattenedValues,
  readLiveValues,
  RENDER_SCALE,
  type FlattenedPage,
  type Values,
} from "./readFields";
import { readScannedPage, type ScanPageResult } from "./scans";
import { summarise } from "./signatures";

/** A file to inspect. */
export interface FileRef {
  /** Full path. */
  path: string;
  /** File name only. */
  name: string;
}

/** One of our forms, filled in on a computer. */
export interface DigitalForm {
  /** The form version. */
  entry: TemplateEntry;
  /** The answers. */
  values: Values;
  /** Problems found (signatures, personal number, overflowing text, ...). */
  warnings: Message[];
}

/** Everything learned about one file. */
export interface FileReport {
  /** File name. */
  name: string;
  /** What the file is (see `classify.ts`): a form id, an attachment kind or a `KIND_...` value. */
  kind: string;
  /** Remarks shown in the file sheet's note column (joined with "; "); empty when there is nothing to say. */
  notes: Message[];
  /** Whether {@link FileReport.notes} also go into the applicant's warnings. */
  noteIsWarning: boolean;
  /** Digital signatures (PDFs only). */
  signatures: SignatureSummary[];
  /** Answers, when the file is one of our forms filled in on a computer. */
  form: DigitalForm | null;
  /** Successfully read pages, when the file is a scan or photo of one of our paper forms. */
  paperPages: ScanPageResult[];
}

/** Remark for a successfully read paper form (informational, not a warning). */
export const NOTE_PAPER_FORM: Message = msg("import-workbook-text-paperForm");

/**
 * Inspects one submitted file.
 * @param ports - The adapters.
 * @param index - Every known form version.
 * @param file - The file.
 * @returns What the file is and what it contains. Never throws for a bad file;
 *   problems are reported in the result instead.
 */
export async function inspectFile(ports: InspectPorts, index: TemplateIndex, file: FileRef): Promise<FileReport> {
  const ext = extension(file.name);
  const report: FileReport = {
    name: file.name,
    kind: "",
    notes: [],
    noteIsWarning: true,
    signatures: [],
    form: null,
    paperPages: [],
  };

  if (IMAGE_EXTENSIONS.has(ext)) {
    report.kind = KIND_IMAGE;
    if (ports.scans) {
      const img = await ports.scans.images.decode(await ports.fs.readFile(file.path), ext);
      if (img) await readPaper(ports, index, [img], report);
    }
    return report;
  }
  if (ext !== ".pdf") {
    report.kind = KIND_OTHER_FILE;
    return report;
  }

  const bytes = await ports.fs.readFile(file.path);
  let textDoc: PdfTextDocument | null = null;
  try {
    let cls: Classification;
    try {
      textDoc = await ports.textInspector.open(bytes);
      cls = await classify(textDoc, index);
    } catch {
      cls = { kind: KIND_UNREADABLE, entry: null, note: null };
    }
    report.kind = cls.kind;
    report.notes = cls.note ? [cls.note] : [];
    report.signatures = await readSignatures(ports, bytes);

    if (cls.kind === KIND_SCANNED && ports.scans) {
      const pages = await rasterizeAll(ports, bytes).catch(() => null);
      if (pages) await readPaper(ports, index, pages, report);
    }
    if (cls.entry && textDoc) {
      try {
        report.form = await readDigitalForm(ports, cls.entry, bytes, textDoc, report.signatures);
      } catch {
        report.notes = [msg("import-log-warning-formFieldsUnreadable")];
      }
    }
    return report;
  } finally {
    await textDoc?.close();
  }
}

/** Classifies a PDF from the text of its first three pages. */
async function classify(doc: PdfTextDocument, index: TemplateIndex): Promise<Classification> {
  const texts: string[] = [];
  for (let i = 0; i < Math.min(3, doc.pageCount); i++) texts.push(runsToText(await doc.textRuns(i)));
  return classifyPdfText(texts[0] ?? "", texts.join(" "), index);
}

/** The file's signatures; one `error` entry if the file could not be checked. */
async function readSignatures(ports: InspectPorts, bytes: Uint8Array): Promise<SignatureSummary[]> {
  try {
    return summarise(await ports.signatures.inspect(bytes));
  } catch (e) {
    return [
      {
        status: "error",
        error: (e as Error).name || "Error",
        name: "",
        id: "",
        time: "",
      },
    ];
  }
}

/** Draws every page as a picture (for scanned PDFs). */
async function rasterizeAll(ports: InspectPorts, bytes: Uint8Array): Promise<GrayImage[]> {
  const doc = await ports.rasterizer.open(bytes);
  try {
    const out: GrayImage[] = [];
    for (let i = 0; i < doc.pageCount; i++) out.push(await doc.renderPage(i, RENDER_SCALE));
    return out;
  } finally {
    await doc.close();
  }
}

/** Reads pictures of paper forms into the report. Pages that look like ours but cannot be read are explained in the note. */
async function readPaper(ports: InspectPorts, index: TemplateIndex, pages: GrayImage[], report: FileReport): Promise<void> {
  const problems: Message[] = [];
  for (const img of pages) {
    const page = await readScannedPage(ports.scans!, img, index);
    if (page.entry && !page.note) report.paperPages.push(page);
    else if (page.note && (page.page !== null || page.entry)) problems.push(page.note);
  }
  if (report.paperPages.length) {
    report.kind = report.paperPages[0].entry!.id;
    report.notes = problems.length ? problems : [NOTE_PAPER_FORM];
    report.noteIsWarning = problems.length > 0;
  } else if (problems.length) {
    report.notes = problems;
  }
}

/** Reads the answers of one of our forms (fillable or flattened) and checks them. */
async function readDigitalForm(
  ports: InspectPorts, entry: TemplateEntry, bytes: Uint8Array, doc: PdfTextDocument, sigs: SignatureSummary[],
): Promise<DigitalForm> {
  const live = await ports.fieldReader.readFields(bytes);
  let values: Values;
  let overflow: string[] = [];
  const flattened = !hasLiveValues(live);
  if (!flattened) {
    values = readLiveValues(live, entry);
  } else {
    const pages: FlattenedPage[] = [];
    for (let i = 0; i < doc.pageCount; i++) {
      const pageIndex = i;
      pages.push({
        runs: await doc.textRuns(i),
        height: doc.pageSize(i).height,
        render: async () => {
          const r = await ports.rasterizer.open(bytes);
          try {
            return await r.renderPage(pageIndex, RENDER_SCALE);
          } finally {
            await r.close();
          }
        },
      });
    }
    ({ values, overflow } = await readFlattenedValues(pages, entry));
  }

  const warnings: Message[] = [];
  if (!flattened && !sigs.length) warnings.push(msg("import-log-warning-notSignedStillFillable"));
  else warnings.push(...checkRoles(values, sigs, entry.vittnen, entry.intygare));
  warnings.push(...overflow.map((field) => msg("import-log-warning-textMayBeCut", { field })));
  warnings.push(...typedValueWarnings(values), ...tickWarnings(values));
  return { entry, values, warnings };
}

/** Checks on typed answers (forms filled in on a computer only; on paper the text is handwritten). */
export function typedValueWarnings(values: Values): Message[] {
  const w: Message[] = [];
  const p = personnummerProblem(values.personnummer ?? "");
  if (p) w.push(p);
  if ("personnummer" in values && !values.personnummer && !values.fodelsedatum) w.push(msg("import-log-warning-noPersonalNumberOrBirthDate"));
  return w;
}

/** Checks on ticked boxes (digital and paper forms): things the committee must look at. */
export function tickWarnings(values: Values): Message[] {
  const w: Message[] = [];
  if (values.fortsattning_bilaga === "X") w.push(msg("import-log-warning-textContinuesInAttachment"));
  if (values.stip_goransson_sandviken_stud === "X") w.push(msg("import-log-warning-checkGoranssonSandvikenThesis"));
  return w;
}
