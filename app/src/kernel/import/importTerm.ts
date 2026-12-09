/**
 * # Import applications — Use case
 *
 * **What it does:** reads every application of a term into the review workbook.
 * It is what happens when the user presses "Läs in ansökningar".
 *
 * **Steps:**
 * 1. Find the term's `inkommet` folder (one subfolder per applicant) and the
 *    template index of the project.
 * 2. Open `ansokningar.xlsx` if it exists, so earlier work is kept; otherwise
 *    start a new one.
 * 3. For each applicant, in alphabetical order:
 *    - inspect each file (`inspectFile.ts`)
 *    - summarise the applicant (`applicant.ts`)
 *    - write the results (`reviewBook.ts`)
 * 4. Save the workbook.
 *
 * **What you will find here:** {@link importTerm} and its option/result types.
 *
 * @packageDocumentation
 */
import type { ImportPorts, Reporter } from "../ports";
import { FileBusyError, UserError } from "../model/errors";
import { baseName, cleanPathInput, joinPath, parentPath } from "../util/path";
import { INBOX_DIR, INDEX_FILE, TEMPLATE_DIR, WORKBOOK_FILE, readTemplateIndex } from "../project/projectFiles";
import { summariseApplicant } from "./applicant";
import { inspectFile, type FileRef, type FileReport } from "./inspectFile";
import { newReviewWorkbook, ReviewBook } from "./reviewBook";

/** Import settings. */
export interface ImportOptions {
  /** The term folder (e.g. `HT26`) that contains `inkommet`, or the `inkommet` folder itself. */
  termDir: string;
  /** The project folder, whose `mallar/index.json` describes the forms. */
  projectDir: string;
  /** Receives progress messages. */
  reporter?: Reporter;
}

/** Short result per applicant, for the app window. */
export interface ApplicantSummary {
  /** The applicant's folder name. */
  folder: string;
  /** Forms found, e.g. `"ansokan (sv)"`. */
  forms: string[];
  /** Warnings, in Swedish. */
  warnings: string[];
}

/** What an import produced. */
export interface ImportResult {
  /** Where the review workbook was saved. */
  workbookPath: string;
  /** One entry per applicant folder. */
  applicants: ApplicantSummary[];
}

/**
 * Imports a term's applications.
 * @param ports - The adapters to use (see `ImportPorts`).
 * @param opts - Folders and progress reporter.
 * @returns Where the workbook was saved, and a short summary per applicant.
 * @throws `UserError` if a folder or the template index is missing, or the
 *   workbook is open in Excel.
 */
export async function importTerm(ports: ImportPorts, opts: ImportOptions): Promise<ImportResult> {
  const { inbox, workbookPath } = await locateFolders(ports, opts.termDir);
  const index = await readTemplateIndex(ports.fs, opts.projectDir);
  if (!index) throw new UserError(`Hittar inte ${TEMPLATE_DIR}/${INDEX_FILE} i ${opts.projectDir}. Bygg blanketterna först.`);

  const book = new ReviewBook(
    (await ports.fs.exists(workbookPath))
      ? await ports.workbooks.load(await readWorkbook(ports, workbookPath))
      : newReviewWorkbook(ports.workbooks),
  );

  const folders = (await ports.fs.readDir(inbox)).filter((e) => e.isDirectory).map((e) => e.name).sort();
  if (!folders.length) opts.reporter?.info(`Inga sökandemappar i ${inbox}`);

  const applicants: ApplicantSummary[] = [];
  for (const folder of folders) {
    const reports: FileReport[] = [];
    for (const file of await applicantFiles(ports, joinPath(inbox, folder))) reports.push(await inspectFile(ports, index, file));
    const applicant = summariseApplicant(folder, reports);
    book.recordApplicant(applicant);
    applicants.push({ folder, forms: applicant.forms, warnings: applicant.warnings });
    opts.reporter?.info(`${folder.padEnd(30)} ${applicant.forms.length} blankett(er), ${applicant.warnings.length} varning(ar)`);
  }

  try {
    await ports.fs.writeFile(workbookPath, await book.toBytes());
  } catch (e) {
    if (e instanceof FileBusyError) throw new UserError(`Kunde inte spara ${WORKBOOK_FILE}: filen är öppen i Excel. Stäng den och kör igen.`);
    throw e;
  }
  return { workbookPath, applicants };
}

/** Finds the applicants' folder and where the workbook goes. */
async function locateFolders(ports: ImportPorts, input: string): Promise<{ inbox: string; workbookPath: string }> {
  const termDir = cleanPathInput(input);
  const sub = joinPath(termDir, INBOX_DIR);
  const inbox = (await ports.fs.exists(sub)) ? sub : termDir;
  if (!(await ports.fs.exists(inbox))) throw new UserError(`Hittar inte mappen ${inbox}`);
  const workbookDir = baseName(inbox) === INBOX_DIR ? parentPath(inbox) : termDir;
  return { inbox, workbookPath: joinPath(workbookDir, WORKBOOK_FILE) };
}

/** Every file in an applicant's folder and its subfolders, in a stable order. Hidden files and Office lock files (`~$…`) are skipped. */
async function applicantFiles(ports: ImportPorts, dir: string): Promise<FileRef[]> {
  const found: (FileRef & { parts: string[] })[] = [];
  const walk = async (d: string, parts: string[]) => {
    for (const e of await ports.fs.readDir(d)) {
      const p = joinPath(d, e.name);
      if (e.isDirectory) await walk(p, [...parts, e.name]);
      else if (e.isFile && !e.name.startsWith(".") && !e.name.startsWith("~$")) found.push({ path: p, name: e.name, parts: [...parts, e.name] });
    }
  };
  await walk(dir, []);
  return found.sort((a, b) => compareParts(a.parts, b.parts)).map(({ path, name }) => ({ path, name }));
}

/** Orders paths folder by folder, like the original tool. */
function compareParts(a: string[], b: string[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return a.length - b.length;
}

/** Reads the existing workbook, with a friendly message if Excel holds it. */
async function readWorkbook(ports: ImportPorts, path: string): Promise<Uint8Array> {
  try {
    return await ports.fs.readFile(path);
  } catch (e) {
    if (e instanceof FileBusyError) throw new UserError(`${WORKBOOK_FILE} är öppen i Excel. Stäng den och kör igen.`);
    throw e;
  }
}
