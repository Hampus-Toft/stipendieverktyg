/**
 * # Build forms - Use case
 *
 * **What it does:** creates every form in both Swedish and English from
 * the project's form definitions. It is what happens when the user presses
 * "Bygg blanketter".
 *
 * **Where the definitions come from:** `blankettdefinitioner.xlsx`, converted
 * into the form definition model (`convertWorkbook.ts`, ADR 0015). With the
 * form designer on (`useDefinitionsFile`), `blanketter.json` is read instead
 * when the project has one: the file the designer saves ({@link saveDefinitions}).
 *
 * **Steps:**
 * 1. Read the definitions and check every row (all mistakes are reported
 *    together, and nothing is written if there are any).
 * 2. For each form and language, lay it out twice. The first pass finds the
 *    number of pages and the version code. The second prints them in the footer
 *    and the QR codes (the code depends only on field positions, so both passes
 *    agree).
 * 3. Draw the PDF and save it twice: in `blanketter/` under a friendly name (to
 *    publish) and in `mallar/` under its version id (the archive).
 * 4. Add the version to `mallar/index.json`. Earlier versions are kept, so
 *    forms already handed out can still be read.
 *
 * **What you will find here:** {@link buildForms}, {@link layOutForm}, {@link loadDefinitions},
 * {@link readDefinitions}, {@link saveDefinitions}, {@link LoadedDefinitions},
 * {@link formatTimestamp}, {@link scholarshipRules}, and the {@link BuildReport} / {@link BuiltForm} result types.
 *
 * @packageDocumentation
 */
import type { BuildPorts, MarkerEncoder, Reporter } from "../ports";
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
  DEFINITIONS_JSON_FILE,
  projectPaths,
  readTemplateIndex,
  writeTemplateIndex,
} from "../project/projectFiles";
import type { FormDefinition, FormDefinitions, Scholarship } from "../model/formDefinition";
import { convertWorkbook } from "./convertWorkbook";
import { parseDefinitionsFile, serializeDefinitions } from "./definitionsFile";
import {
  FormLayout,
  PAGE_H,
  PAGE_W,
  type Lang,
  type LayoutResult,
} from "./layoutEngine";
import { safeFileName } from "./texts";
import { msg, type Message } from "../i18n/messages";
import { validateDefinitions } from "./validate";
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
  /**
   * Read `blanketter.json` when the project has one (the form designer's file,
   * ADR 0015). Off: always the workbook. On only with the feature `formDesigner`.
   */
  useDefinitionsFile?: boolean;
}

/** Form definitions, and which file they were read from. */
export interface LoadedDefinitions {
  /** The definitions. */
  defs: FormDefinitions;
  /** The file's name: `blanketter.json` or `blankettdefinitioner.xlsx`. */
  file: string;
}

/** Local date and time as `"YYYY-MM-DD HH:MM"`, as stored in the template index. */
export function formatTimestamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Lays out one form in one language, twice: the first pass finds the number of
 * pages and the version code, the second prints them in the footer and the QR
 * codes. The code depends only on field positions, so both passes agree.
 * @param ports - Text metrics and the hasher for the version code.
 * @param defs - All definitions.
 * @param form - The form.
 * @param lang - The language.
 * @param encoder - Makes the scan marks; `null` for none.
 * @returns The final layout and the version code.
 * @throws `DefinitionError` for an unknown placeholder in a text.
 */
export async function layOutForm(
  ports: Pick<BuildPorts, "metrics" | "hasher">,
  defs: FormDefinitions,
  form: FormDefinition,
  lang: Lang,
  encoder: MarkerEncoder | null,
): Promise<{ layout: LayoutResult; hash: string }> {
  const first = new FormLayout(defs, form, lang, ports.metrics, encoder).build();
  const hash = await geometryHash(ports.hasher, form.id, lang, first.fields);
  const layout = new FormLayout(defs, form, lang, ports.metrics, encoder, { totalPages: first.pageCount, formHash: hash }).build();
  return { layout, hash };
}

/**
 * Reads a project's form definitions: `blanketter.json` when asked to and the
 * project has one, otherwise `blankettdefinitioner.xlsx`, converted.
 * @param ports - Files, and the spreadsheet reader for the workbook.
 * @param projectDir - The project folder.
 * @param useDefinitionsFile - Prefer `blanketter.json` (the form designer is on).
 * @returns The definitions and the file they came from.
 * @throws `DefinitionError` if no file is there, the workbook is locked by Excel,
 *   or a value cannot be read.
 */
export async function readDefinitions(
  ports: Pick<BuildPorts, "fs" | "spreadsheet">,
  projectDir: string,
  useDefinitionsFile = false,
): Promise<LoadedDefinitions> {
  const paths = projectPaths(projectDir);
  if (useDefinitionsFile && (await ports.fs.exists(paths.definitionsFile))) {
    return { defs: parseDefinitionsFile(await ports.fs.readTextFile(paths.definitionsFile)), file: DEFINITIONS_JSON_FILE };
  }
  if (!(await ports.fs.exists(paths.definitions))) {
    throw new DefinitionError(msg("build-dialog-error-definitionsMissing", { file: DEFINITIONS_FILE, folder: projectDir }));
  }
  let bytes: Uint8Array;
  try {
    bytes = await ports.fs.readFile(paths.definitions);
  } catch (e) {
    if (e instanceof FileBusyError) throw new DefinitionError(msg("build-dialog-error-definitionsLocked", { file: DEFINITIONS_FILE }));
    throw e;
  }
  return { defs: convertWorkbook(await ports.spreadsheet.readSheets(bytes)), file: DEFINITIONS_FILE };
}

/**
 * Reads a project's form definitions (see {@link readDefinitions}).
 * @param ports - Files, and the spreadsheet reader for the workbook.
 * @param projectDir - The project folder.
 * @param useDefinitionsFile - Prefer `blanketter.json` (the form designer is on).
 * @returns The definitions.
 * @throws `DefinitionError` as {@link readDefinitions}.
 */
export async function loadDefinitions(
  ports: Pick<BuildPorts, "fs" | "spreadsheet">,
  projectDir: string,
  useDefinitionsFile = false,
): Promise<FormDefinitions> {
  return (await readDefinitions(ports, projectDir, useDefinitionsFile)).defs;
}

/**
 * Saves form definitions as the project's `blanketter.json`. They are saved
 * even with problems, so no work is lost; the build refuses them until fixed.
 * @param ports - Files.
 * @param projectDir - The project folder.
 * @param defs - The definitions.
 * @returns The file's full path.
 */
export async function saveDefinitions(ports: Pick<BuildPorts, "fs">, projectDir: string, defs: FormDefinitions): Promise<string> {
  const path = projectPaths(projectDir).definitionsFile;
  await ports.fs.writeTextFile(path, serializeDefinitions(defs));
  return path;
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
  const { defs, file } = await readDefinitions(ports, projectDir, opts.useDefinitionsFile);
  const forms = defs.forms.filter((f) => f.included);
  const problems = validateDefinitions(defs);
  if (problems.length) throw new DefinitionError(msg("build-dialog-error-definitionMistakes", { file }), problems.map((p) => p.message));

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

  for (const form of forms) {
    for (const lang of ["sv", "en"] as Lang[]) {
      const { layout: final, hash } = await layOutForm(ports, defs, form, lang, encoder);
      for (const w of final.warnings) {
        const id = JSON.stringify(w);
        if (!seen.has(id)) warnings.push(w);
        seen.add(id);
      }
      const pdf = await ports.renderer.render(final.document);

      const name = form.fileName[lang] || `${form.id}_${lang}`;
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
        titel: form.title.sv,
        vittnen: final.nWitness,
        intygare: final.nCert,
        kraver: form.requires,
        byggd: formatTimestamp(ports.clock.now()),
        fields: final.fields,
        radio_labels: final.radioLabels,
      };
      if (defs.documentKinds.length) entry.documentKinds = defs.documentKinds;
      const rules = scholarshipRules(defs.scholarships, final.fields);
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
 * @param scholarships - The scholarships.
 * @param fields - The version's fields; a scholarship is on the form when its tick box `stip_<key>` is.
 * @returns One rule per scholarship on the form that has a requirement or a reminder, in list order.
 */
export function scholarshipRules(scholarships: Scholarship[], fields: FieldPlacement[]): ScholarshipRule[] {
  const names = new Set(fields.map((f) => f.name));
  return scholarships
    .filter((s) => names.has(`stip_${s.key}`))
    .map((s) => ({
      key: s.key,
      requires: s.requires,
      reminderSv: s.reminder.sv,
      reminderEn: s.reminder.en || s.reminder.sv,
    }))
    .filter((r) => r.requires.length || r.reminderSv || r.reminderEn);
}
