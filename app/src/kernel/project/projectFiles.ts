/**
 * # Project files - Kernel (shared rules)
 *
 * **What it is:** the names of the files and folders the program works with, and
 * reading/writing the template index.
 *
 * **Why it exists:** both use cases (building forms and importing applications)
 * must agree on where things are. Keeping every name in one place means a
 * folder can never be called one thing in one part of the program and
 * something else in another.
 *
 * A **project folder** looks like this:
 * ```
 * <project>/
 *   blanketter.json             the nation's description of every form (ADR 0015)
 *   blanketter/                 finished PDFs to publish on the website
 *     sjalvkontroll/            the applicant self-check page, published with them
 *   mallar/                     archive the importer needs - do not delete
 *     index.json                where every field of every version sits
 *     ansokan-sv-848631.pdf     a copy of each version ever built
 * ```
 * A **term folder** (one per semester) looks like this:
 * ```
 * HT26/
 *   inkommet/                   one subfolder per applicant, with their files
 *   ansokningar.xlsx            the review workbook the importer writes
 * ```
 *
 * **What you will find here:** the name constants, {@link projectPaths},
 * {@link readTemplateIndex} and {@link writeTemplateIndex}.
 *
 * @packageDocumentation
 */
import type { FileSystem } from "../ports";
import type { TemplateIndex } from "../model/template";
import { joinPath } from "../util/path";

/** The file that describes every form; the form designer edits it (ADR 0015). */
export const DEFINITIONS_FILE = "blanketter.json";
/** Folder for the finished PDFs to publish. */
export const OUTPUT_DIR = "blanketter";
/** Folder inside {@link OUTPUT_DIR} for the applicant self-check page (ADR 0011). */
export const SELFCHECK_DIR = "sjalvkontroll";
/** Folder for the archive the importer needs. */
export const TEMPLATE_DIR = "mallar";
/** The template index inside {@link TEMPLATE_DIR}. */
export const INDEX_FILE = "index.json";
/** Folder inside a term folder with one subfolder per applicant. */
export const INBOX_DIR = "inkommet";
/** The review workbook written into the term folder. */
export const WORKBOOK_FILE = "ansokningar.xlsx";

/** Full paths of everything in a project folder. */
export interface ProjectPaths {
  /** The project folder itself. */
  root: string;
  /** `blanketter.json`. */
  definitions: string;
  /** `blanketter/`: the PDFs to publish. */
  outputDir: string;
  /** `mallar/`: the archive the importer needs. */
  templateDir: string;
  /** `mallar/index.json`. */
  templateIndex: string;
}

/**
 * Full paths of everything in a project folder.
 * @param projectDir - The project folder.
 */
export function projectPaths(projectDir: string): ProjectPaths {
  const templateDir = joinPath(projectDir, TEMPLATE_DIR);
  return {
    root: projectDir,
    definitions: joinPath(projectDir, DEFINITIONS_FILE),
    outputDir: joinPath(projectDir, OUTPUT_DIR),
    templateDir,
    templateIndex: joinPath(templateDir, INDEX_FILE),
  };
}

/**
 * Reads the template index.
 * @returns The index, or `null` if forms have never been built in this project.
 */
export async function readTemplateIndex(fs: FileSystem, projectDir: string): Promise<TemplateIndex | null> {
  const path = projectPaths(projectDir).templateIndex;
  return (await fs.exists(path)) ? (JSON.parse(await fs.readTextFile(path)) as TemplateIndex) : null;
}

/**
 * Saves the template index as readable JSON (one space per indent level, which
 * keeps the large file small while a person can still read and compare it).
 */
export async function writeTemplateIndex(fs: FileSystem, projectDir: string, index: TemplateIndex): Promise<void> {
  await fs.writeTextFile(projectPaths(projectDir).templateIndex, JSON.stringify(index, null, 1));
}
