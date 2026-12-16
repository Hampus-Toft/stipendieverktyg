/**
 * # Build forms - Use case
 *
 * **What it does:** creates every form in both Swedish and English from
 * `blankettdefinitioner.xlsx`. It is what happens when the user presses
 * "Bygg blanketter".
 *
 * **Steps:**
 * 1. Read the definitions workbook and check every row (all mistakes are
 *    reported together, and nothing is written if there are any).
 * 2. For each form and language, lay it out twice. The first pass finds the
 *    number of pages and the version code. The second prints them in the footer
 *    and the QR codes (the code depends only on field positions, so both passes
 *    agree).
 * 3. Draw the PDF and save it twice: in `blanketter/` under a friendly name (to
 *    publish) and in `mallar/` under its version id (the archive).
 * 4. Add the version to `mallar/index.json`. Earlier versions are kept, so
 *    forms already handed out can still be read.
 *
 * **What you will find here:** {@link buildForms}, {@link loadDefinitions},
 * {@link formatTimestamp}, {@link scholarshipRules}, and the {@link BuildReport} / {@link BuiltForm} result types.
 *
 * @packageDocumentation
 */
import type { BuildPorts, Reporter } from "../ports";
import { DefinitionError, FileBusyError } from "../model/errors";
import { MARKER_DICTIONARY, markerCorners } from "../model/scanMarks";
import {
  templateId,
  type FieldPlacement,
  type ScholarshipRule,
  type TemplateEntry,
} from "../model/template";
import { baseName, joinPath } from "../util/path";
import {
  DEFINITIONS_FILE,
  projectPaths,
  readTemplateIndex,
  writeTemplateIndex,
} from "../project/projectFiles";
import { parseDefinitions, type Definitions, type Row } from "./definitions";
import {
  FormLayout,
  PAGE_H,
  PAGE_W,
  type Lang,
} from "./layoutEngine";
import { safeFileName, split } from "./texts";
import { msg, type Message } from "../i18n/messages";
import { validateForm, validateRequirements } from "./validate";
import { geometryHash } from "./versionHash";

/** One created PDF. */
export interface BuiltForm {
  /** File name in `blanketter/`. */
  file: string;
  /** Form id, e.g. `"ansokan"`. */
  formId: string;
  /** Language. */
  lang: Lang;
  /** Number of pages. */
  pages: number;
  /** Version code. */
  hash: string;
}

/** What a build produced. */
export interface BuildReport {
  /** Every created PDF, in build order. */
  built: BuiltForm[];
  /** Non-fatal notes for the user, e.g. missing English texts. */
  warnings: Message[];
}

/** Build settings. */
export interface BuildOptions {
  /** Print the scan marks for paper copies (default `true`). */
  scanMarks?: boolean;
  /** Receives progress messages. */
  reporter?: Reporter;
}

/** Local date and time as `"YYYY-MM-DD HH:MM"`, as stored in the template index. */
export function formatTimestamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Reads and parses `blankettdefinitioner.xlsx` from a project folder.
 * @throws `DefinitionError` if the file is missing, locked by Excel, or malformed.
 */
export async function loadDefinitions(ports: Pick<BuildPorts, "fs" | "spreadsheet">, projectDir: string): Promise<Definitions> {
  const path = projectPaths(projectDir).definitions;
  if (!(await ports.fs.exists(path))) throw new DefinitionError(msg("build-dialog-error-definitionsMissing", { file: DEFINITIONS_FILE, folder: projectDir }));
  let bytes: Uint8Array;
  try {
    bytes = await ports.fs.readFile(path);
  } catch (e) {
    if (e instanceof FileBusyError) throw new DefinitionError(msg("build-dialog-error-definitionsLocked", { file: DEFINITIONS_FILE }));
    throw e;
  }
  return parseDefinitions(await ports.spreadsheet.readSheets(bytes));
}

/**
 * Builds every form in both languages.
 * @param ports - The adapters to use (see `BuildPorts`).
 * @param projectDir - The project folder (contains `blankettdefinitioner.xlsx`).
 * @param opts - Scan marks on/off and a progress reporter.
 * @returns What was built, and any notes for the user.
 * @throws `DefinitionError` listing every mistake in the definitions, or naming
 *   a PDF that is open in another program.
 */
export async function buildForms(ports: BuildPorts, projectDir: string, opts: BuildOptions = {}): Promise<BuildReport> {
  const defs = await loadDefinitions(ports, projectDir);
  const errs = [...defs.forms.flatMap((f) => validateForm(f, defs.stip)), ...validateRequirements(defs)];
  if (errs.length) throw new DefinitionError(msg("build-dialog-error-definitionMistakes", { file: DEFINITIONS_FILE }), errs);

  const paths = projectPaths(projectDir);
  const outDir = paths.outputDir;
  const tplDir = paths.templateDir;
  await ports.fs.mkdir(outDir);
  await ports.fs.mkdir(tplDir);
  // keep entries of earlier versions: PDFs already handed out must stay readable
  const index = (await readTemplateIndex(ports.fs, projectDir)) ?? {};
  const warnings: Message[] = [];
  const seen = new Set<string>();
  const built: BuiltForm[] = [];
  const scanMarks = opts.scanMarks ?? true;
  const encoder = scanMarks ? ports.markers : null;

  for (const form of defs.forms) {
    for (const lang of ["sv", "en"] as Lang[]) {
      const first = new FormLayout(defs, form, lang, ports.metrics, encoder).build();
      const hash = await geometryHash(
        ports.hasher, form.id, lang,
        first.fields,
      );
      const final = new FormLayout(defs, form, lang, ports.metrics, encoder, { totalPages: first.pageCount, formHash: hash }).build();
      for (const w of final.warnings) {
        const id = JSON.stringify(w);
        if (!seen.has(id)) warnings.push(w);
        seen.add(id);
      }
      const pdf = await ports.renderer.render(final.document);

      const name = (lang === "sv" ? form.meta.filnamn_svenska : form.meta.filnamn_english) || `${form.id}_${lang}`;
      const outPath = joinPath(outDir, safeFileName(name) + ".pdf");
      try {
        await ports.fs.writeFile(outPath, pdf);
      } catch (e) {
        if (e instanceof FileBusyError) throw new DefinitionError(msg("build-dialog-error-pdfBusy", { file: baseName(outPath) }));
        throw e;
      }
      const tid = templateId(form.id, lang, hash);
      await ports.fs.writeFile(joinPath(tplDir, `${tid}.pdf`), pdf);
      const entry: TemplateEntry = {
        id: form.id,
        lang,
        hash,
        titel: form.meta.titel_svenska,
        vittnen: final.nWitness,
        intygare: final.nCert,
        kraver: split(form.meta["kräver"]),
        byggd: formatTimestamp(ports.clock.now()),
        fields: final.fields,
        radio_labels: final.radioLabels,
      };
      if (defs.kinds) entry.documentKinds = defs.kinds;
      const rules = scholarshipRules(defs.stip, final.fields);
      if (rules.length) entry.scholarshipRules = rules;
      if (scanMarks) {
        entry.scan = {
          dictionary: MARKER_DICTIONARY,
          pageWidth: PAGE_W,
          pageHeight: PAGE_H,
          pages: final.pageCount,
          markers: final.markers.map((m) => ({ id: m.id, page: m.page, corners: markerCorners(m) })),
        };
      }
      index[tid] = entry;
      built.push({
        file: baseName(outPath),
        formId: form.id,
        lang,
        pages: final.pageCount,
        hash,
      });
      opts.reporter?.info(msg("build-log-text-formBuilt", { file: baseName(outPath).padEnd(58), pages: final.pageCount, hash }));
    }
  }
  await writeTemplateIndex(ports.fs, projectDir, index);
  for (const w of warnings) opts.reporter?.warn(w);
  return { built, warnings };
}

/**
 * The requirements and reminders of the scholarships an applicant can tick on one form version.
 * @param stip - The rows of the "Stipendier" sheet.
 * @param fields - The version's fields; a scholarship is on the form when its tick box `stip_<key>` is.
 * @returns One rule per scholarship on the form that has a `kräver` or a reminder, in sheet order.
 */
export function scholarshipRules(stip: Row[], fields: FieldPlacement[]): ScholarshipRule[] {
  const names = new Set(fields.map((f) => f.name));
  return stip
    .filter((s) => names.has(`stip_${s.nyckel}`))
    .map((s) => ({
      key: s.nyckel,
      requires: split(s["kräver"]).filter((k) => k),
      reminderSv: s["påminnelse_svenska"] ?? "",
      reminderEn: s["påminnelse_english"] || s["påminnelse_svenska"] || "",
    }))
    .filter((r) => r.requires.length || r.reminderSv || r.reminderEn);
}
